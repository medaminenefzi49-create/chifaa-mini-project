const STOP_WORDS = new Set([
  'bonjour', 'salut', 'merci', 'comment', 'pourquoi', 'peux', 'peut',
  'vous', 'nous', 'avec', 'dans', 'pour', 'une', 'des', 'les', 'est',
  'sont', 'application', 'app', 'faire', 'avoir', 'etre', 'quel',
  'quelle', 'quels', 'quelles', 'quoi', 'mon', 'ma', 'mes', 'ton',
  'ta', 'tes', 'son', 'sa', 'ses', 'qui', 'que', 'donne', 'donner',
  'veux', 'voudrais', 'moi', 'svp', 's il', 'plait',
  'شنوة', 'شنو', 'كيفاش', 'علاش', 'نحب', 'نجم', 'تنجم', 'عندي',
  'هذا', 'هذي', 'اللي', 'على', 'في', 'من', 'مع', 'متاع',
]);

function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokenizeSearchText(value) {
  return normalizeSearchText(value)
    .split(' ')
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function scoreKnowledgeArticle(article, words) {
  const titleWords = new Set(tokenizeSearchText(article.title));
  const topicWords = new Set(tokenizeSearchText(article.topic));
  const contentWords = new Set(tokenizeSearchText(article.content_text));

  const titleMatches = words.filter((word) => titleWords.has(word));
  const topicMatches = words.filter((word) => topicWords.has(word));
  const contentMatches = words.filter((word) => contentWords.has(word));

  return {
    score: titleMatches.length * 5 + topicMatches.length * 4 + contentMatches.length,
    relevant: titleMatches.length > 0 || topicMatches.length > 0 || contentMatches.length >= 2,
  };
}

function isAppInfoQuestion(value) {
  const text = normalizeSearchText(value);
  const french =
    (text.includes('chifaa') && /(c est quoi|qu est ce que|que fait|presente|presentation|parle|objectif|but)/.test(text)) ||
    (text.includes('application') && /(presente|presentation|fonctionne|sert|objectif|but|que fait)/.test(text)) ||
    /(presente moi|parle moi de).*(chifaa|application)/.test(text);
  const arabic =
    /(شنو|شنوة).*(شفاء|chifaa|التطبيق)/.test(text) ||
    /(عرفني|فسرلي|احكيلي).*(شفاء|chifaa|التطبيق)/.test(text) ||
    /(شنوة|شنو).*(يعمل|تعمل).*(التطبيق|شفاء)/.test(text);
  return french || arabic;
}

function isGreeting(value) {
  const text = normalizeSearchText(value);
  return /^(bonjour|salut|bonsoir|hello|coucou|مرحبا|سلام|عسلامة|السلام عليكم)$/.test(text);
}

function getAppInfoReply(language) {
  if (language === 'French') {
    return "CHIFAA est une application de démonstration conçue pour accompagner les personnes concernées par le cancer en Tunisie. Elle regroupe un compagnon conversationnel, une bibliothèque de fiches d'information, un espace personnel de suivi accessible avec consentement, un annuaire de services et des outils de gestion des données personnelles. Les fiches médicales ne sont affichées que si elles sont réellement validées et encore valides. CHIFAA ne remplace pas un professionnel de santé, ne pose aucun diagnostic et ne recommande aucune dose de médicament. Certaines données de cette démonstration sont fictives.";
  }
  return "CHIFAA تطبيق تجريبي يهدف لمرافقة الأشخاص المعنيين بالسرطان في تونس. فيه مرافق للمحادثة، مكتبة fiches معلوماتية، فضاء شخصي للمتابعة بعد الموافقة، دليل خدمات، وأدوات للتصرف في البيانات الشخصية. الـfiches الطبية ما تظهر كان إذا كانت مصادق عليها فعلياً ومازالت صالحة. CHIFAA ما يعوّضش الطبيب، وما يعطيش تشخيص ولا يحدّد جرعات الدواء. بعض البيانات في النسخة التجريبية وهمية.";
}

function getGreetingReply(language) {
  return language === 'French'
    ? "Bonjour ! Je suis le compagnon de démonstration de CHIFAA. Je peux vous présenter les fonctionnalités de l'application ou vous aider à trouver les rubriques disponibles."
    : "عسلامة! أنا المرافق التجريبي متاع CHIFAA. نجم نفسرلك وظائف التطبيق ونعاونك تلقى الأقسام والخدمات الموجودة فيه.";
}

module.exports = {
  normalizeSearchText,
  tokenizeSearchText,
  scoreKnowledgeArticle,
  isAppInfoQuestion,
  isGreeting,
  getAppInfoReply,
  getGreetingReply,
};
