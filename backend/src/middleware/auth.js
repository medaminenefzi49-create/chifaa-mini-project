const jwt = require('jsonwebtoken');
const db = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_jwt_secret_change_me_for_production_only';

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '4h' });
}

function requireUserAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Token manquant' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.type !== 'user') return res.status(403).json({ error: 'Accès réservé aux utilisatrices' });
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: 'Token invalide ou expiré' });
  }
}

function requireStaffAuth(allowedRoles = []) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Token staff manquant' });
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.type !== 'staff') return res.status(403).json({ error: 'Accès réservé à l\'équipe CHIFAA' });
      if (allowedRoles.length > 0 && !allowedRoles.includes(decoded.role) && decoded.role !== 'Admin') {
        return res.status(403).json({ error: `Rôle insuffisant (${decoded.role})` });
      }
      req.staff = decoded;
      next();
    } catch {
      return res.status(401).json({ error: 'Token staff invalide ou expiré' });
    }
  };
}

// Strict consent guard: blocks reading/writing health tables without active 'Health data' consent
async function requireHealthConsent(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT consent_version FROM consents
       WHERE user_pid = $1 AND consent_purpose = 'Health data' AND consent_status = 'Given'
       ORDER BY given_at DESC LIMIT 1`,
      [req.user.user_pid]
    );
    if (rows.length === 0) {
      return res.status(403).json({
        error: 'Consentement santé requis',
        code: 'HEALTH_CONSENT_REQUIRED',
      });
    }
    req.healthConsentVersion = rows[0].consent_version;
    next();
  } catch (err) {
    next(err);
  }
}

async function logStaffAccess(staffId, tableName, recordRef, action, purpose = 'Audit') {
  try {
    await db.query(
      `INSERT INTO access_log (staff_id, table_name, record_ref, action, purpose)
       VALUES ($1, $2, $3, $4, $5)`,
      [staffId, tableName, String(recordRef), action, purpose]
    );
  } catch (err) {
    console.error('Failed to write access_log:', err.message);
  }
}

module.exports = {
  signToken,
  requireUserAuth,
  requireStaffAuth,
  requireHealthConsent,
  logStaffAccess,
};
