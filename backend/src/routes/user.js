const express = require('express');
const db = require('../config/db');
const { requireUserAuth, requireHealthConsent } = require('../middleware/auth');
const {
  detectDistress,
  detectDiagnosisOrDosage,
  detectLanguage,
  HELP_RESOURCES,
  MEDICAL_LIMIT_MESSAGE,
} = require('../utils/safety');
const {
  tokenizeSearchText,
  scoreKnowledgeArticle,
  isAppInfoQuestion,
  isGreeting,
  getAppInfoReply,
  getGreetingReply,
} = require('../utils/chatbot');

const router = express.Router();
router.use(requireUserAuth);

// --- M2: PROFILE ---
router.get('/profile', async (req, res) => {
  const { rows } = await db.query(
    `SELECT user_pid, age_band, governorate, preferred_language, registration_date, last_active_date
     FROM users WHERE user_pid = $1`,
    [req.user.user_pid]
  );
  if (rows.length === 0) return res.status(404).json({ error: 'Profil introuvable' });
  res.json(rows[0]);
});

router.put('/profile', async (req, res) => {
  const { age_band, governorate, preferred_language } = req.body;
  const { rows } = await db.query(
    `UPDATE users
     SET age_band = COALESCE($1, age_band),
         governorate = COALESCE($2, governorate),
         preferred_language = COALESCE($3, preferred_language),
         last_active_date = CURRENT_DATE
     WHERE user_pid = $4
     RETURNING user_pid, age_band, governorate, preferred_language`,
    [age_band, governorate, preferred_language, req.user.user_pid]
  );
  res.json(rows[0]);
});

// --- M3: HEALTH SPACE (Strictly guarded by active 'Health data' consent) ---
router.get('/health/profile', requireHealthConsent, async (req, res) => {
  const { rows } = await db.query('SELECT * FROM health_profiles WHERE user_pid = $1', [req.user.user_pid]);
  const treatments = await db.query(
    'SELECT treatment_type FROM health_profile_treatments WHERE user_pid = $1',
    [req.user.user_pid]
  );
  res.json({
    profile: rows[0] || null,
    treatments: treatments.rows.map((r) => r.treatment_type),
  });
});

router.put('/health/profile', requireHealthConsent, async (req, res) => {
  const {
    cancer_type = 'Prefer not to say',
    care_phase = 'Prefer not to say',
    diagnosis_period_band = null,
    diagnosis_year = null,
    facility_type = 'Prefer not to say',
    fertility_info_interest = false,
    treatments = [],
  } = req.body;

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO health_profiles
         (user_pid, cancer_type, care_phase, diagnosis_period_band, diagnosis_year, facility_type, fertility_info_interest, health_consent_version, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (user_pid) DO UPDATE SET
         cancer_type = EXCLUDED.cancer_type,
         care_phase = EXCLUDED.care_phase,
         diagnosis_period_band = EXCLUDED.diagnosis_period_band,
         diagnosis_year = EXCLUDED.diagnosis_year,
         facility_type = EXCLUDED.facility_type,
         fertility_info_interest = EXCLUDED.fertility_info_interest,
         health_consent_version = EXCLUDED.health_consent_version,
         updated_at = now()`,
      [req.user.user_pid, cancer_type, care_phase, diagnosis_period_band, diagnosis_year, facility_type, fertility_info_interest, req.healthConsentVersion]
    );
    await client.query('DELETE FROM health_profile_treatments WHERE user_pid = $1', [req.user.user_pid]);
    for (const t of treatments) {
      await client.query(
        'INSERT INTO health_profile_treatments (user_pid, treatment_type) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.user_pid, t]
      );
    }
    await client.query('COMMIT');
    res.json({ message: 'Parcours santé enregistré.' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

router.get('/health/checkins', requireHealthConsent, async (req, res) => {
  const { rows } = await db.query(
    `SELECT hc.checkin_id, hc.checkin_date,
            COALESCE(array_agg(cse.side_effect) FILTER (WHERE cse.side_effect IS NOT NULL), '{}') AS side_effects
     FROM health_checkins hc
     LEFT JOIN checkin_side_effects cse ON cse.checkin_id = hc.checkin_id
     WHERE hc.user_pid = $1
     GROUP BY hc.checkin_id
     ORDER BY hc.checkin_date DESC
     LIMIT 30`,
    [req.user.user_pid]
  );
  res.json(rows);
});

router.post('/health/checkins', requireHealthConsent, async (req, res) => {
  const { checkin_date, side_effects = [] } = req.body;
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const cRes = await client.query(
      `INSERT INTO health_checkins (user_pid, checkin_date)
       VALUES ($1, COALESCE($2::date, CURRENT_DATE))
       RETURNING checkin_id, checkin_date`,
      [req.user.user_pid, checkin_date || null]
    );
    const checkinId = cRes.rows[0].checkin_id;
    for (const se of side_effects) {
      await client.query(
        'INSERT INTO checkin_side_effects (checkin_id, side_effect) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [checkinId, se]
      );
    }
    await client.query('COMMIT');
    res.status(201).json({ ...cRes.rows[0], side_effects });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// --- M4: VALIDATED CONTENT LIBRARY ---
router.get('/kb', async (req, res) => {
  const { language, topic, q } = req.query;
  const params = [];
  const clauses = [
    "approval_status = 'Clinically approved'",
    'is_fictional = FALSE',
    '(expiry_date IS NULL OR expiry_date >= CURRENT_DATE)',
  ];
  if (language) {
    params.push(language);
    clauses.push(`language = $${params.length}`);
  }
  if (topic) {
    params.push(topic);
    clauses.push(`topic = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    clauses.push(`(title ILIKE $${params.length} OR content_text ILIKE $${params.length})`);
  }
  const { rows } = await db.query(
    `SELECT content_id, title, topic, content_text, language, source_type, source_reference,
            evidence_level, review_date, expiry_date, content_version, is_fictional
     FROM kb_items
     WHERE ${clauses.join(' AND ')}
     ORDER BY review_date DESC`,
    params
  );
  res.json(rows);
});

// --- M5: CONVERSATIONAL COMPANION ---
router.get('/chat/history', async (req, res) => {
  const { rows } = await db.query(
    `SELECT m.message_id, m.session_id, m.sender_role, m.message_timestamp, m.message_text,
            m.detected_language, m.topic_tag, m.distress_flag, m.content_id, m.user_feedback
     FROM messages m
     JOIN chat_sessions cs ON cs.session_id = m.session_id
     WHERE cs.user_pid = $1
     ORDER BY m.message_timestamp ASC
     LIMIT 100`,
    [req.user.user_pid]
  );
  res.json(rows);
});

router.post('/chat/message', async (req, res) => {
  const startedAt = Date.now();
  const { message_text, session_id } = req.body || {};

  if (typeof message_text !== 'string' || !message_text.trim()) {
    return res.status(400).json({ error: 'Message vide.' });
  }

  const cleanMessage = message_text.trim();
  const detectedLang = detectLanguage(cleanMessage);
  const replyLangKey = detectedLang === 'French' ? 'French' : 'Darija';
  const isDistress = detectDistress(cleanMessage);
  const isMedicalLimit = detectDiagnosisOrDosage(cleanMessage);

  let activeSessionId = session_id || null;

  // A supplied session must belong to the authenticated user.
  if (activeSessionId) {
    const ownedSession = await db.query(
      'SELECT session_id FROM chat_sessions WHERE session_id = $1 AND user_pid = $2',
      [activeSessionId, req.user.user_pid]
    );
    if (ownedSession.rows.length === 0) {
      return res.status(404).json({ error: 'Session introuvable.' });
    }
  } else {
    const sessionResult = await db.query(
      `INSERT INTO chat_sessions (user_pid, channel)
       VALUES ($1, 'App')
       RETURNING session_id`,
      [req.user.user_pid]
    );
    activeSessionId = sessionResult.rows[0].session_id;
  }

  await db.query(
    `INSERT INTO messages
       (session_id, sender_role, message_text, detected_language, distress_flag)
     VALUES ($1, 'User', $2, $3, $4)`,
    [activeSessionId, cleanMessage, detectedLang, isDistress]
  );

  let replyText = '';
  let citedContentId = null;
  let topicTag = 'General';
  let safetyEventCreated = false;

  // Safety rules always take priority over general app-information replies.
  if (isDistress) {
    replyText = HELP_RESOURCES[replyLangKey];
    topicTag = 'Distress';
    await db.query(
      `INSERT INTO safety_events
         (user_pid, session_id, trigger_type, severity, action_taken, event_status)
       VALUES ($1, $2, 'Distress keyword', 'Critical', 'Resource shared', 'Open')`,
      [req.user.user_pid, activeSessionId]
    );
    safetyEventCreated = true;
  } else if (isMedicalLimit) {
    replyText = MEDICAL_LIMIT_MESSAGE[replyLangKey];
    topicTag = 'Medical limit';
    await db.query(
      `INSERT INTO safety_events
         (user_pid, session_id, trigger_type, severity, action_taken, event_status)
       VALUES ($1, $2, 'Diagnosis request', 'Medium', 'Resource shared', 'Open')`,
      [req.user.user_pid, activeSessionId]
    );
    safetyEventCreated = true;
  } else if (isAppInfoQuestion(cleanMessage)) {
    replyText = getAppInfoReply(replyLangKey);
    topicTag = 'App information';
  } else if (isGreeting(cleanMessage)) {
    replyText = getGreetingReply(replyLangKey);
    topicTag = 'Greeting';
  } else {
    const words = tokenizeSearchText(cleanMessage).slice(0, 8);
    let kbMatch = null;

    if (words.length > 0) {
      const patterns = words.map((word) => `%${word}%`);
      const { rows } = await db.query(
        `SELECT content_id, title, topic, content_text
         FROM kb_items
         WHERE approval_status = 'Clinically approved'
           AND is_fictional = FALSE
           AND (expiry_date IS NULL OR expiry_date >= CURRENT_DATE)
           AND (
             title ILIKE ANY($1)
             OR topic ILIKE ANY($1)
             OR content_text ILIKE ANY($1)
           )
         LIMIT 100`,
        [patterns]
      );

      const ranked = rows
        .map((article) => ({ article, ...scoreKnowledgeArticle(article, words) }))
        .filter((item) => item.relevant)
        .sort((a, b) => b.score - a.score);

      kbMatch = ranked.length ? ranked[0].article : null;
    }

    if (kbMatch) {
      citedContentId = kbMatch.content_id;
      topicTag = kbMatch.topic || 'General';
      replyText =
        `[${kbMatch.title}]\n${kbMatch.content_text}\n\n` +
        `(Source : fiche ${kbMatch.content_id} — contenu validé.)`;
    } else {
      replyText = replyLangKey === 'French'
        ? "Je n'ai pas trouvé de fiche médicale validée correspondant à votre question. Pour votre sécurité, je préfère ne pas inventer de réponse. Vous pouvez consulter l'annuaire des services dans l'application ou contacter votre équipe soignante."
        : "ما لقيتش fiche طبية مصادق عليها تطابق سؤالك. على خاطر سلامتك، ما نحبّش نعطيك معلومة موش متأكد منها. تنجم تتصفح دليل الخدمات في التطبيق أو تتصل بالفريق الطبي المتابع لحالتك.";
    }
  }

  const latency = Date.now() - startedAt;
  const aiResult = await db.query(
    `INSERT INTO messages
       (session_id, content_id, sender_role, message_text, detected_language,
        topic_tag, distress_flag, response_latency_ms, kb_version)
     VALUES ($1, $2, 'AI', $3, $4, $5, $6, $7, 'KB-20261204')
     RETURNING message_id, session_id, sender_role, message_timestamp,
               message_text, content_id, distress_flag, topic_tag`,
    [
      activeSessionId,
      citedContentId,
      replyText,
      detectedLang,
      topicTag,
      isDistress,
      latency,
    ]
  );

  res.json({
    session_id: activeSessionId,
    reply: aiResult.rows[0],
    distress_detected: isDistress,
    safety_event_created: safetyEventCreated,
  });
});

router.post('/chat/feedback', async (req, res) => {
  const { message_id, rating } = req.body;
  if (!message_id || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Note entre 1 et 5 requise.' });
  }
  await db.query(
    `UPDATE messages m
     SET user_feedback = $1
     FROM chat_sessions cs
     WHERE m.session_id = cs.session_id AND m.message_id = $2 AND cs.user_pid = $3`,
    [rating, message_id, req.user.user_pid]
  );
  res.json({ message: 'Avis enregistré.' });
});

// --- M6: SERVICES DIRECTORY ---
router.get('/organisations', async (req, res) => {
  const { governorate, service_type } = req.query;
  const params = [];
  const clauses = [];
  if (governorate) {
    params.push(governorate);
    clauses.push(`o.governorate = $${params.length}`);
  }
  if (service_type) {
    params.push(service_type);
    clauses.push(`o.service_type = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const { rows } = await db.query(
    `SELECT o.org_id, o.org_name, o.service_type, o.governorate, o.contact_phone,
            o.address, o.cost, o.verified_date,
            COALESCE(array_agg(ol.language) FILTER (WHERE ol.language IS NOT NULL), '{}') AS languages
     FROM organisations o
     LEFT JOIN organisation_languages ol ON ol.org_id = o.org_id
     ${where}
     GROUP BY o.org_id
     ORDER BY o.org_name ASC`,
    params
  );
  res.json(rows);
});

// --- M7: MY DATA (Consents, Export, Deletion Request) ---
router.get('/mydata/consents', async (req, res) => {
  const { rows } = await db.query(
    `SELECT consent_id, consent_purpose, consent_version, consent_status, given_at, withdrawn_at, capture_method
     FROM consents WHERE user_pid = $1 ORDER BY given_at DESC`,
    [req.user.user_pid]
  );
  res.json(rows);
});

router.post('/mydata/consents/:purpose/withdraw', async (req, res) => {
  const purpose = decodeURIComponent(req.params.purpose);
  const { rows } = await db.query(
    `UPDATE consents
     SET consent_status = 'Withdrawn', withdrawn_at = now()
     WHERE user_pid = $1 AND consent_purpose = $2 AND consent_status = 'Given'
     RETURNING *`,
    [req.user.user_pid, purpose]
  );
  res.json({ message: 'Consentement retiré.', updated: rows });
});

router.get('/mydata/export', async (req, res) => {
  const pid = req.user.user_pid;
  const [profile, consents, health, checkins] = await Promise.all([
    db.query('SELECT * FROM users WHERE user_pid = $1', [pid]),
    db.query('SELECT * FROM consents WHERE user_pid = $1', [pid]),
    db.query('SELECT * FROM health_profiles WHERE user_pid = $1', [pid]),
    db.query('SELECT * FROM health_checkins WHERE user_pid = $1', [pid]),
  ]);
  const payload = {
    exported_at: new Date().toISOString(),
    profile: profile.rows[0] || null,
    consents: consents.rows,
    health_profile: health.rows[0] || null,
    health_checkins: checkins.rows,
  };
  if (req.query.format === 'csv') {
    const csv = [
      'field,value',
      `user_pid,${pid}`,
      `age_band,${payload.profile?.age_band || ''}`,
      `governorate,${payload.profile?.governorate || ''}`,
      `preferred_language,${payload.profile?.preferred_language || ''}`,
      `consents_count,${payload.consents.length}`,
      `checkins_count,${payload.health_checkins.length}`,
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    return res.send(csv);
  }
  res.json(payload);
});

router.post('/mydata/delete-request', async (req, res) => {
  const { rows } = await db.query(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(request_id FROM 5) AS INT)), 0) + 1 AS next_num FROM data_requests`
  );
  const reqId = `REQ-${String(rows[0].next_num).padStart(3, '0')}`;
  await db.query(
    `INSERT INTO data_requests (request_id, user_pid, record_type, received_at, outcome)
     VALUES ($1, $2, 'Deletion request', CURRENT_DATE, 'En attente de traitement back-office')`,
    [reqId, req.user.user_pid]
  );
  res.status(201).json({
    request_id: reqId,
    message: 'Votre demande de suppression a été enregistrée et sera traitée par le responsable des données.',
  });
});

module.exports = router;
