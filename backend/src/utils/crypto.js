const crypto = require('crypto');

const ALGO = 'aes-256-gcm';

function getKey() {
  const hex = process.env.PHONE_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  return Buffer.from(hex, 'hex');
}

function hashPhone(phone) {
  const normalized = String(phone).replace(/\s+/g, '').trim();
  const pepper = process.env.PHONE_HASH_PEPPER || 'dev_pepper_change_me';
  return crypto.createHash('sha256').update(`${pepper}:${normalized}`).digest('hex');
}

function encryptText(plainText) {
  if (!plainText) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Store [12 bytes IV | 16 bytes Auth Tag | Ciphertext] in BYTEA
  return Buffer.concat([iv, tag, encrypted]);
}

function decryptText(buffer) {
  if (!buffer) return null;
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const encrypted = buffer.subarray(28);
  const decipher = crypto.createDecipheriv(ALGO, getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

module.exports = { hashPhone, encryptText, decryptText };
