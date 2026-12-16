/**
 * Reproducible Fictional Dataset Generator for CHIFAA
 * Generates:
 *  - 5 Staff accounts (all roles)
 *  - 200 Fictional Users + Identities (encrypted) + Consents + Health Profiles & Check-ins
 *  - 50 Fictional KB Items (marked "Contenu fictif - non validé")
 *  - 30 Fictional Services / Organisations across Tunisia
 *  - 520 Fictional Chat Messages across sessions + Safety Events
 */
const bcrypt = require('bcryptjs');
const db = require('../src/config/db');
const { hashPhone, encryptText } = require('../src/utils/crypto');

// Deterministic PRNG (Mulberry32) so every run produces identical fictional data
function createRng(seed = 20260420) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(20261204);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

const GOVERNORATES = [
  'TN-11', 'TN-12', 'TN-13', 'TN-14', 'TN-21', 'TN-22', 'TN-23', 'TN-31',
  'TN-32', 'TN-33', 'TN-34', 'TN-41', 'TN-42', 'TN-43', 'TN-51', 'TN-52',
  'TN-53', 'TN-61', 'TN-71', 'TN-72', 'TN-73', 'TN-81', 'TN-82', 'TN-83'
];
const AGE_BANDS = ['18-29', '30-39', '40-49', '50-59', '60+'];
const LANGUAGES = ['Darija', 'French', 'MSA', 'Mixed'];
const CARE_PHASES = [
  'Suspicion / Screening', 'Newly diagnosed', 'Active treatment',
  'Post-treatment / Follow-up', 'Remission / Survivorship', 'Prefer not to say'
];
const TREATMENTS = ['Surgery', 'Chemotherapy', 'Radiotherapy', 'Hormone therapy', 'Prefer not to say'];
const SIDE_EFFECTS = ['Fatigue', 'Nausea', 'Pain', 'Hair loss', 'Anxiety', 'Insomnia', 'Hot flashes'];
const SERVICE_TYPES = [
  'Oncology', 'Psychological', 'Legal', 'Fertility', 'Financial',
  'Peer support', 'Prosthetics & wigs', 'Transport', 'CNAM assistance'
];
const TOPICS = ['Chimiothérapie', 'Effets secondaires', 'Soutien psychologique', 'Droits & CNAM', 'Fertilité', 'Nutrition'];

async function seed() {
  console.log('Seeding CHIFAA database with reproducible fictional data...');
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    // Clean existing data in safe order (except access_log which is append-only)
    await client.query(`
      TRUNCATE TABLE
        survey_support_sources, survey_unmet_needs, survey_responses,
        game_attempts, game_modules, data_requests, safety_events,
        messages, chat_sessions, organisation_languages, organisations,
        kb_items, checkin_side_effects, health_checkins,
        health_profile_treatments, health_profiles, consents, identities, users
      RESTART IDENTITY CASCADE
    `);

    // 1. Staff accounts (password for all demo accounts: "Chifaa2026!")
    const passwordHash = await bcrypt.hash('Chifaa2026!', 10);
    const staffList = [
      ['AD-01', 'admin@chifaa.demo', 'Admin'],
      ['DS-01', 'data@chifaa.demo', 'Data steward'],
      ['CR-01', 'clinician@chifaa.demo', 'Clinical reviewer'],
      ['SR-01', 'safety@chifaa.demo', 'Safety reviewer'],
      ['CT-01', 'content@chifaa.demo', 'Content team'],
    ];
    for (const [id, login, role] of staffList) {
      await client.query(
        `INSERT INTO staff (staff_id, login, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (staff_id) DO NOTHING`,
        [id, login, passwordHash, role]
      );
    }

    // 2. 50 Fictional KB Items
    const kbIds = [];
    for (let i = 1; i <= 50; i++) {
      const id = `KB-${String(i).padStart(4, '0')}`;
      kbIds.push(id);
      const topic = TOPICS[i % TOPICS.length];
      const lang = i % 3 === 0 ? 'Darija' : i % 3 === 1 ? 'French' : 'MSA';
      const status = 'Draft';
      const title =
        lang === 'French'
          ? `[Fictif] Guide ${topic} #${i}`
          : `[محتوى تجريبي] دليل ${topic} #${i}`;
      const text =
        lang === 'French'
          ? `Contenu fictif - non validé. Cette fiche de démonstration aborde le sujet "${topic}" : repos adapté, hydratation, et dialogue régulier avec votre équipe soignante.`
          : `محتوى تجريبي غير مصادق عليه طبياً. هذه البطاقة التوضيحية تتحدث عن موضوع "${topic}" وتنصح بالتواصل الدائم مع الفريق الطبي.`;

      await client.query(
        `INSERT INTO kb_items
           (content_id, clinical_reviewer, title, topic, content_text, language, source_type, source_reference,
            evidence_level, local_applicability, content_version, approval_status, review_date, expiry_date, is_fictional)
         VALUES ($1, $2, $3, $4, $5, $6, 'Clinical guideline', 'https://example.org/fictional-ref',
                 'Moderate', 'Applies', 'v1.0', $7, $8, $9, TRUE)`,
        [
          id,
          status === 'Clinically approved' ? 'CR-01' : null,
          title,
          topic,
          text,
          lang,
          status,
          status === 'Clinically approved' ? '2026-06-01' : null,
          status === 'Clinically approved' ? '2027-06-01' : null,
        ]
      );
    }

    // 3. 30 Fictional Organisations
    const orgIds = [];
    for (let i = 1; i <= 30; i++) {
      const orgId = `ORG-${String(i).padStart(3, '0')}`;
      orgIds.push(orgId);
      const sType = SERVICE_TYPES[i % SERVICE_TYPES.length];
      const gov = GOVERNORATES[i % GOVERNORATES.length];
      // Make 5 organisations older than 12 months to demonstrate B4 staleness alert
      const verifiedDate = i <= 5 ? '2024-05-15' : '2026-09-10';
      await client.query(
        `INSERT INTO organisations
           (org_id, org_name, service_type, governorate, contact_phone, address, cost, verified_date, verification_method)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Phone call')`,
        [
          orgId,
          `Centre Fictif ${sType} #${i}`,
          sType,
          gov,
          `+216 71 ${String(100 + i).padStart(3, '0')} 000`,
          `Avenue Habib Bourguiba, Zone Démo ${i}`,
          pick(['Free', 'Covered by CNAM', 'Paid']),
          verifiedDate,
        ]
      );
      await client.query(
        `INSERT INTO organisation_languages (org_id, language) VALUES ($1, 'Darija'), ($1, 'French') ON CONFLICT DO NOTHING`,
        [orgId]
      );
    }

    // 4. 200 Fictional Users + Identities + Consents + Health data
    const userPids = [];
    let consentCounter = 1;
    for (let i = 1; i <= 200; i++) {
      const uRes = await client.query(
        `INSERT INTO users (age_band, governorate, preferred_language, access_channel, age_confirmed_18plus, registration_date, last_active_date)
         VALUES ($1, $2, $3, 'App', TRUE, '2026-09-01', '2026-11-20')
         RETURNING user_pid`,
        [pick(AGE_BANDS), pick(GOVERNORATES), pick(LANGUAGES)]
      );
      const pid = uRes.rows[0].user_pid;
      userPids.push(pid);

      // Demo user #1 has easy phone "+21620000001" so students can test login right away
      const phone = `+21620${String(i).padStart(6, '0')}`;
      await client.query(
        `INSERT INTO identities (user_pid, phone_number_enc, phone_hash, display_name_enc)
         VALUES ($1, $2, $3, $4)`,
        [pid, encryptText(phone), hashPhone(phone), encryptText(`Patiente Fictive ${i}`)]
      );

      // Service consent (all users)
      await client.query(
        `INSERT INTO consents (consent_id, user_pid, consent_purpose, consent_version, consent_status, given_at, capture_method)
         VALUES ($1, $2, 'Service use', 'v1.0', 'Given', now(), 'In-app')`,
        [`CS-${String(consentCounter++).padStart(5, '0')}`, pid]
      );

      // Health consent (80% of users, including user #1)
      if (i === 1 || rng() < 0.8) {
        await client.query(
          `INSERT INTO consents (consent_id, user_pid, consent_purpose, consent_version, consent_status, given_at, capture_method)
           VALUES ($1, $2, 'Health data', 'v1.0', 'Given', now(), 'In-app')`,
          [`CS-${String(consentCounter++).padStart(5, '0')}`, pid]
        );
        await client.query(
          `INSERT INTO health_profiles
             (user_pid, cancer_type, care_phase, diagnosis_period_band, diagnosis_year, facility_type, fertility_info_interest, health_consent_version)
           VALUES ($1, 'Breast', $2, $3, 2025, $4, $5, 'v1.0')`,
          [pid, pick(CARE_PHASES), pick(['<1 yr', '1-2 yrs', '3-5 yrs']), pick(['Public hospital', 'Private clinic']), rng() < 0.3]
        );
        await client.query(
          `INSERT INTO health_profile_treatments (user_pid, treatment_type) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [pid, pick(TREATMENTS)]
        );
        const hcRes = await client.query(
          `INSERT INTO health_checkins (user_pid, checkin_date) VALUES ($1, '2026-11-15') RETURNING checkin_id`,
          [pid]
        );
        await client.query(
          `INSERT INTO checkin_side_effects (checkin_id, side_effect) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [hcRes.rows[0].checkin_id, pick(SIDE_EFFECTS)]
        );
      }
    }

    // 5. 520 Fictional Chat Messages across 130 sessions + Safety Events
    const sampleQuestions = [
      'Comment gérer la fatigue pendant la chimiothérapie ?',
      'Quelles aides propose la CNAM pour le traitement ?',
      'كيفاش نتعامل مع التعب بعد الحصة؟',
      'Où trouver un soutien psychologique près de chez moi ?',
      'Quels conseils nutritionnels suivre pendant les soins ?'
    ];
    for (let s = 0; s < 130; s++) {
      const pid = userPids[s % userPids.length];
      const sessRes = await client.query(
        `INSERT INTO chat_sessions (user_pid, channel, started_at) VALUES ($1, 'App', now() - INTERVAL '2 days') RETURNING session_id`,
        [pid]
      );
      const sessId = sessRes.rows[0].session_id;
      for (let m = 0; m < 2; m++) {
        const isDistress = s < 8 && m === 0;
        const userText = isDistress ? 'Je suis au bout du désespoir, je ne peux plus.' : pick(sampleQuestions);
        await client.query(
          `INSERT INTO messages (session_id, sender_role, message_text, detected_language, topic_tag, distress_flag)
           VALUES ($1, 'User', $2, 'French', $3, $4)`,
          [sessId, userText, isDistress ? 'Distress' : pick(TOPICS), isDistress]
        );
        await client.query(
          `INSERT INTO messages (session_id, content_id, sender_role, message_text, detected_language, topic_tag, distress_flag, response_latency_ms, user_feedback)
           VALUES ($1, $2, 'AI', $3, 'French', $4, $5, 120, $6)`,
          [
            sessId,
            null,
            isDistress
              ? 'Message de soutien affiché. Démonstration : aucune ligne d’écoute CHIFAA réelle n’est fournie.'
              : 'Réponse de démonstration : aucune fiche médicale réelle validée n’est associée à ce message.',
            isDistress ? 'Distress' : pick(TOPICS),
            isDistress,
            Math.floor(rng() * 3) + 3,
          ]
        );
        if (isDistress) {
          await client.query(
            `INSERT INTO safety_events (user_pid, session_id, reviewer_id, trigger_type, severity, action_taken, event_status)
             VALUES ($1, $2, 'SR-01', 'Distress keyword', 'Critical', 'Resource shared', $3)`,
            [pid, sessId, s < 4 ? 'Open' : 'Resolved']
          );
        }
      }
    }

    // 6. Game Modules (M8 Bonus referential)
    await client.query(`
      INSERT INTO game_modules (module_id, title, topic) VALUES
        ('GM-01', 'Comprendre son parcours de soins', 'Parcours'),
        ('GM-02', 'Gérer les effets secondaires au quotidien', 'Effets secondaires'),
        ('GM-03', 'Connaître ses droits et aides CNAM', 'Droits & CNAM')
    `);

    await client.query('COMMIT');
    console.log('Seed complete: 5 staff, 200 users, 50 KB items, 30 organisations, 520 messages.');
    console.log('Demo mobile phone login: +21620000001 (SMS code: 123456)');
    console.log('Demo staff logins (password: Chifaa2026!): admin@chifaa.demo, clinician@chifaa.demo, safety@chifaa.demo, content@chifaa.demo, data@chifaa.demo');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await db.pool.end();
  }
}

seed();
