const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { hashPhone, encryptText } = require('../utils/crypto');
const { signToken } = require('../middleware/auth');

const router = express.Router();

async function nextConsentId(client) {
  const { rows } = await client.query(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(consent_id FROM 4) AS INT)), 0) + 1 AS next_num FROM consents`
  );
  return `CS-${String(rows[0].next_num).padStart(5, '0')}`;
}

// M1: Register user with 18+ verification, separate consents, encrypted phone, pseudonym UUID
router.post('/register', async (req, res) => {
  const {
    age_confirmed_18plus,
    phone_number,
    display_name,
    age_band = '30-39',
    governorate = 'TN-11',
    preferred_language = 'French',
    consents = {},
  } = req.body;

  if (age_confirmed_18plus !== true) {
    return res.status(400).json({
      error: "L'application est réservée aux femmes de 18 ans et plus. Veuillez vous rapprocher d'un professionnel de santé ou d'un proche adulte.",
      code: 'AGE_UNDER_18',
    });
  }
  if (!consents.service_use) {
    return res.status(400).json({ error: "Le consentement d'utilisation du service est obligatoire." });
  }
  if (!phone_number || String(phone_number).trim().length < 8) {
    return res.status(400).json({ error: 'Numéro de téléphone valide requis.' });
  }

  const phoneHash = hashPhone(phone_number);
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT user_pid FROM identities WHERE phone_hash = $1', [phoneHash]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Un compte existe déjà avec ce numéro. Connectez-vous.' });
    }

    const userRes = await client.query(
      `INSERT INTO users (age_band, governorate, preferred_language, access_channel, age_confirmed_18plus, last_active_date)
       VALUES ($1, $2, $3, 'App', TRUE, CURRENT_DATE)
       RETURNING user_pid, age_band, governorate, preferred_language`,
      [age_band, governorate, preferred_language]
    );
    const user = userRes.rows[0];

    await client.query(
      `INSERT INTO identities (user_pid, phone_number_enc, phone_hash, display_name_enc)
       VALUES ($1, $2, $3, $4)`,
      [user.user_pid, encryptText(phone_number), phoneHash, encryptText(display_name || null)]
    );

    const consentPurposes = [
      { key: 'service_use', label: 'Service use' },
      { key: 'health_data', label: 'Health data' },
      { key: 'survey', label: 'Survey' },
    ];
    for (const cp of consentPurposes) {
      if (consents[cp.key]) {
        const cid = await nextConsentId(client);
        await client.query(
          `INSERT INTO consents (consent_id, user_pid, consent_purpose, consent_version, consent_status, given_at, capture_method)
           VALUES ($1, $2, $3, 'v1.0', 'Given', now(), 'In-app')`,
          [cid, user.user_pid, cp.label]
        );
      }
    }

    await client.query('COMMIT');
    const token = signToken({ type: 'user', user_pid: user.user_pid });
    res.status(201).json({
      message: 'Inscription réussie (SMS simulé validé).',
      token,
      user,
      simulated_sms_code: '123456',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: "Erreur lors de l'inscription." });
  } finally {
    client.release();
  }
});

// M1: Login via phone + simulated SMS OTP ('123456' in demo mode)
router.post('/login-sms', async (req, res) => {
  const { phone_number, sms_code } = req.body;
  if (!phone_number) return res.status(400).json({ error: 'Numéro de téléphone requis.' });
  if (sms_code !== '123456') {
    return res.status(401).json({ error: 'Code SMS invalide (en mode démo, utilisez 123456).' });
  }
  try {
    const phoneHash = hashPhone(phone_number);
    const { rows } = await db.query(
      `SELECT u.user_pid, u.age_band, u.governorate, u.preferred_language
       FROM identities i
       JOIN users u ON u.user_pid = i.user_pid
       WHERE i.phone_hash = $1`,
      [phoneHash]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Aucun compte trouvé pour ce numéro.' });
    }
    await db.query('UPDATE users SET last_active_date = CURRENT_DATE WHERE user_pid = $1', [rows[0].user_pid]);
    const token = signToken({ type: 'user', user_pid: rows[0].user_pid });
    res.json({ token, user: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur de connexion.' });
  }
});

// B1: Staff login (bcrypt password hash + role-based JWT)
router.post('/staff/login', async (req, res) => {
  const { login, password } = req.body;
  if (!login || !password) return res.status(400).json({ error: 'Identifiant et mot de passe requis.' });
  try {
    const { rows } = await db.query(
      `SELECT staff_id, login, password_hash, role, active FROM staff WHERE login = $1`,
      [login]
    );
    if (rows.length === 0 || !rows[0].active) {
      return res.status(401).json({ error: 'Identifiants invalides ou compte désactivé.' });
    }
    const valid = await bcrypt.compare(password, rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Identifiants invalides.' });

    const token = signToken({
      type: 'staff',
      staff_id: rows[0].staff_id,
      role: rows[0].role,
      login: rows[0].login,
    });
    res.json({
      token,
      staff: { staff_id: rows[0].staff_id, login: rows[0].login, role: rows[0].role },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur de connexion staff.' });
  }
});

module.exports = router;
