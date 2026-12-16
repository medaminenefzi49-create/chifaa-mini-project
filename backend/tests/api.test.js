const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPhone, encryptText, decryptText } = require('../src/utils/crypto');
const { detectDistress, detectDiagnosisOrDosage } = require('../src/utils/safety');
const {
  isAppInfoQuestion,
  isGreeting,
  getAppInfoReply,
} = require('../src/utils/chatbot');
const { requireStaffAuth, signToken } = require('../src/middleware/auth');

test('Phone encryption round-trip (AES-256-GCM) and deterministic SHA-256 hash', () => {
  const phone = '+21620123456';
  const enc = encryptText(phone);
  assert.ok(Buffer.isBuffer(enc));
  assert.notEqual(enc.toString('utf8'), phone);
  assert.equal(decryptText(enc), phone);
  assert.equal(hashPhone(phone), hashPhone('+216 20 123 456'));
});

test('Distress detection flags French and Darija crisis keywords', () => {
  assert.equal(detectDistress('Je suis dans un désespoir total'), true);
  assert.equal(detectDistress('تعبانة برشا ومليت من الدنيا'), true);
  assert.equal(detectDistress('Bonjour, quels sont les horaires ?'), false);
});

test('Medical limits block diagnosis and dosage questions', () => {
  assert.equal(detectDiagnosisOrDosage('Quelle est la posologie en mg ?'), true);
  assert.equal(detectDiagnosisOrDosage('Est-ce un cancer selon mes symptômes ?'), true);
  assert.equal(detectDiagnosisOrDosage('Comment contacter une association ?'), false);
});

test('RBAC middleware blocks unauthorized staff roles', () => {
  const contentToken = signToken({ type: 'staff', staff_id: 'CT-01', role: 'Content team' });
  const middleware = requireStaffAuth(['Safety reviewer']);

  let statusCode = 200;
  let body = null;
  const req = { headers: { authorization: `Bearer ${contentToken}` } };
  const res = {
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; },
  };
  let nextCalled = false;
  middleware(req, res, () => { nextCalled = true; });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 403);
  assert.match(body.error, /Rôle insuffisant/);
});


test('Chatbot answers general CHIFAA information without requiring a medical KB article', () => {
  assert.equal(isAppInfoQuestion("Bonjour, peux-tu me présenter l'application CHIFAA ?"), true);
  assert.equal(isAppInfoQuestion('شنوة يعمل تطبيق شفاء؟'), true);
  assert.match(getAppInfoReply('French'), /ne pose aucun diagnostic/);
  assert.match(getAppInfoReply('Darija'), /ما يعطيش تشخيص/);
});

test('Chatbot recognizes greetings separately from medical questions', () => {
  assert.equal(isGreeting('Bonjour'), true);
  assert.equal(isGreeting('عسلامة'), true);
  assert.equal(isGreeting('Quelle dose prendre ?'), false);
});
