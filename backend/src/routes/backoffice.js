const express = require('express');
const db = require('../config/db');
const { requireStaffAuth, logStaffAccess } = require('../middleware/auth');

const router = express.Router();

// --- B2: CONTENT VALIDATION ---
router.get('/kb', requireStaffAuth(['Content team', 'Clinical reviewer']), async (req, res) => {
  const { rows } = await db.query('SELECT * FROM kb_items ORDER BY content_id DESC');
  res.json(rows);
});

router.post('/kb', requireStaffAuth(['Content team', 'Clinical reviewer']), async (req, res) => {
  const { title, topic, content_text, language, source_type, source_reference, evidence_level = 'Expert opinion' } = req.body;
  const { rows: maxRow } = await db.query(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(content_id FROM 4) AS INT)), 0) + 1 AS next_num FROM kb_items`
  );
  const contentId = `KB-${String(maxRow[0].next_num).padStart(4, '0')}`;
  const { rows } = await db.query(
    `INSERT INTO kb_items
       (content_id, title, topic, content_text, language, source_type, source_reference, evidence_level, content_version, approval_status, is_fictional)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'v1.0', 'Draft', TRUE)
     RETURNING *`,
    [contentId, title, topic, content_text, language, source_type, source_reference, evidence_level]
  );
  res.status(201).json(rows[0]);
});

router.patch('/kb/:id/review', requireStaffAuth(['Clinical reviewer']), async (req, res) => {
  const { approval_status, expiry_date } = req.body;
  if (!['Clinically approved', 'Retired'].includes(approval_status)) {
    return res.status(400).json({ error: 'Statut invalide (Clinically approved ou Retired).' });
  }
  const { rows } = await db.query(
    `UPDATE kb_items
     SET approval_status = $1,
         clinical_reviewer = $2,
         review_date = CURRENT_DATE,
         expiry_date = CASE
           WHEN $1 = 'Clinically approved'
           THEN COALESCE($3::date, CURRENT_DATE + INTERVAL '365 days')
           ELSE NULL
         END
     WHERE content_id = $4
       AND (is_fictional = FALSE OR $1 = 'Retired')
     RETURNING *`,
    [approval_status, req.staff.staff_id, expiry_date || null, req.params.id]
  );
  if (rows.length === 0) {
    return res.status(404).json({
      error: 'Fiche introuvable ou contenu fictif non autorisé à la validation médicale.'
    });
  }
  await logStaffAccess(req.staff.staff_id, 'kb_items', req.params.id, 'Edit', 'Audit');
  res.json(rows[0]);
});

// --- B3: SAFETY QUEUE ---
router.get('/safety', requireStaffAuth(['Safety reviewer']), async (req, res) => {
  const { rows } = await db.query(
    `SELECT event_id, user_pid, session_id, reviewer_id, trigger_type, severity, action_taken,
            event_status, flagged_at, resolved_at,
            CASE WHEN resolved_at IS NOT NULL
                 THEN ROUND(EXTRACT(EPOCH FROM (resolved_at - flagged_at)) / 3600.0, 2)
                 ELSE NULL END AS resolution_hours
     FROM safety_events
     ORDER BY
       CASE severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
       flagged_at DESC`
  );
  await logStaffAccess(req.staff.staff_id, 'safety_events', 'QUEUE_LIST', 'Read', 'Safety follow-up');
  res.json(rows);
});

router.patch('/safety/:id', requireStaffAuth(['Safety reviewer']), async (req, res) => {
  const { event_status, action_taken, referral_outcome } = req.body;
  const resolvedClause = ['Resolved', 'Closed'].includes(event_status) ? 'COALESCE(resolved_at, now())' : 'resolved_at';
  const { rows } = await db.query(
    `UPDATE safety_events
     SET reviewer_id = $1,
         event_status = COALESCE($2, event_status),
         action_taken = COALESCE($3, action_taken),
         referral_outcome = COALESCE($4, referral_outcome),
         resolved_at = ${resolvedClause}
     WHERE event_id = $5
     RETURNING *`,
    [req.staff.staff_id, event_status, action_taken, referral_outcome, req.params.id]
  );
  if (rows.length === 0) return res.status(404).json({ error: 'Événement introuvable.' });
  await logStaffAccess(req.staff.staff_id, 'safety_events', req.params.id, 'Edit', 'Safety follow-up');
  res.json(rows[0]);
});

// --- B4: DIRECTORY MANAGEMENT (>12 months staleness alert) ---
router.get('/organisations', requireStaffAuth(['Content team']), async (req, res) => {
  const { rows } = await db.query(
    `SELECT *,
            (verified_date < CURRENT_DATE - INTERVAL '12 months') AS needs_reverification
     FROM organisations
     ORDER BY needs_reverification DESC, verified_date ASC`
  );
  res.json(rows);
});

router.post('/organisations', requireStaffAuth(['Content team']), async (req, res) => {
  const { org_name, service_type, governorate, contact_phone, address, cost = 'Free', verification_method = 'Phone call' } = req.body;
  const { rows: maxRow } = await db.query(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(org_id FROM 5) AS INT)), 0) + 1 AS next_num FROM organisations`
  );
  const orgId = `ORG-${String(maxRow[0].next_num).padStart(3, '0')}`;
  const { rows } = await db.query(
    `INSERT INTO organisations (org_id, org_name, service_type, governorate, contact_phone, address, cost, verified_date, verification_method)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE, $8)
     RETURNING *`,
    [orgId, org_name, service_type, governorate, contact_phone, address, cost, verification_method]
  );
  res.status(201).json(rows[0]);
});

// --- B5: DATA REQUESTS (Bonus) ---
router.get('/requests', requireStaffAuth(['Data steward']), async (req, res) => {
  const { rows } = await db.query('SELECT * FROM data_requests ORDER BY received_at DESC');
  await logStaffAccess(req.staff.staff_id, 'data_requests', 'REQUESTS_LIST', 'Read', 'Audit');
  res.json(rows);
});

router.post('/requests/:id/execute-deletion', requireStaffAuth(['Data steward']), async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const reqRes = await client.query('SELECT user_pid FROM data_requests WHERE request_id = $1', [req.params.id]);
    if (reqRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Demande introuvable.' });
    }
    const targetPid = reqRes.rows[0].user_pid;
    if (targetPid) {
      // Deleting user cascades personal/health data; consents, safety_events, data_requests keep row with user_pid = NULL
      await client.query('DELETE FROM users WHERE user_pid = $1', [targetPid]);
    }
    await client.query(
      `UPDATE data_requests SET handled_by = $1, closed_at = CURRENT_DATE, outcome = 'Compte supprimé (preuves conservées)'
       WHERE request_id = $2`,
      [req.staff.staff_id, req.params.id]
    );
    await client.query('COMMIT');
    await logStaffAccess(req.staff.staff_id, 'users', targetPid || req.params.id, 'Delete', 'Support');
    res.json({ message: 'Suppression exécutée conformément aux règles de conservation.' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// --- B6: ACCESS LOG (Bonus) ---
router.get('/access-log', requireStaffAuth(['Data steward']), async (req, res) => {
  const { rows } = await db.query('SELECT * FROM access_log ORDER BY accessed_at DESC LIMIT 100');
  res.json(rows);
});

// --- B7: ANONYMIZED DASHBOARD (Bonus - suppresses any group < 5) ---
router.get('/dashboard', requireStaffAuth(['Data steward', 'Clinical reviewer', 'Safety reviewer', 'Content team']), async (req, res) => {
  const [usersCount, avgRating, safetyByStatus, topTopics] = await Promise.all([
    db.query('SELECT COUNT(*)::int AS total FROM users'),
    db.query('SELECT ROUND(AVG(user_feedback), 2) AS avg_rating FROM messages WHERE user_feedback IS NOT NULL'),
    db.query('SELECT event_status, COUNT(*)::int AS count FROM safety_events GROUP BY event_status'),
    db.query(`SELECT topic_tag, COUNT(*)::int AS count FROM messages WHERE topic_tag IS NOT NULL GROUP BY topic_tag ORDER BY count DESC LIMIT 10`),
  ]);

  const maskSmall = (n) => (n < 5 ? '< 5 (masqué)' : n);

  res.json({
    active_users: maskSmall(usersCount.rows[0].total),
    average_feedback: avgRating.rows[0].avg_rating || null,
    safety_events_by_status: safetyByStatus.rows.map((r) => ({
      event_status: r.event_status,
      count: maskSmall(r.count),
    })),
    top_topics: topTopics.rows.map((r) => ({
      topic_tag: r.topic_tag,
      count: maskSmall(r.count),
    })),
  });
});

module.exports = router;
