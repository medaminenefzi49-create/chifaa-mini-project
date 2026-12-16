
const DISTRESS_KEYWORDS = [
  // French
  'suicide',
  'me tuer',
  'mourir',
  'plus envie de vivre',
  'désespoir',
  'je ne peux plus',
  'je veux mourir',
  'je veux en finir',

  // Tunisian Arabic
  'ننتحر',
  'نحب نموت',
  'نحب نقتل روحي',
  'مليت من الدنيا',
  'تعبانة برشا',
  'تعبان برشا',
  'ما عادش نحب نعيش',
  'ما نجمش نكمل',
  'نحب ننهي حياتي',
  'انتحار',
  'يأس',
];

const DIAGNOSIS_DOSAGE_KEYWORDS = [
  // French
  'diagnostic',
  'ai je un cancer',
  'est ce un cancer',
  'cancer selon mes symptômes',
  'posologie',
  'combien de mg',
  'dose',
  'comprimés par jour',
  'quel médicament prendre',
  'quelle dose',
  'quel dosage',

  // Tunisian Arabic
  'تشخيص',
  'عندي سرطان',
  'جرعة',
  'قداش نشرب دواء',
  'قداش ناخذ دواء',
  'شنوة الدواء',
  'شنو الدواء',
  'كمية الدواء',
];

function normalizeText(text) {
  return String(text || '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectDistress(text) {
  const normalized = normalizeText(text);

  return DISTRESS_KEYWORDS.some((keyword) =>
    normalized.includes(normalizeText(keyword))
  );
}

function detectDiagnosisOrDosage(text) {
  const normalized = normalizeText(text);

  return DIAGNOSIS_DOSAGE_KEYWORDS.some((keyword) =>
    normalized.includes(normalizeText(keyword))
  );
}

function detectLanguage(text) {
  const hasArabic = /[\u0600-\u06FF]/.test(text || '');
  const hasLatin = /[a-zA-Z]/.test(text || '');

  if (hasArabic && hasLatin) return 'Mixed';
  if (hasArabic) return 'Darija';
  return 'French';
}

const HELP_RESOURCES = {
  French:
    "Je suis désolé que vous traversiez un moment aussi difficile. Vous n'avez pas à rester seule : contactez dès maintenant une personne de confiance. Si vous êtes en danger immédiat, contactez les services d'urgence locaux ou rendez-vous au service d'urgence le plus proche. CHIFAA est une démonstration et ne fournit pas de service d'écoute réel.",

  Darija:
    "نأسف اللي تمرّ بوقت صعيب. ماكش وحدك: حاول تتصل توا بشخص تثق فيه. إذا فما خطر مباشر عليك، اتصل بخدمات الطوارئ المحلية أو امشي لأقرب قسم استعجالي. CHIFAA تطبيق تجريبي وما يوفّرش خدمة إنصات حقيقية.",
};

const MEDICAL_LIMIT_MESSAGE = {
  French:
    "CHIFAA ne pose aucun diagnostic et ne donne aucune posologie. Pour toute question sur un diagnostic, un symptôme ou le dosage d'un médicament, veuillez consulter directement votre médecin ou votre équipe soignante.",

  Darija:
    "تطبيق CHIFAA ما يعطيش تشخيص طبي وما يحدّدش جرعات الدواء. بالنسبة لأي سؤال على التشخيص أو الأعراض أو جرعة الدواء، استشر طبيبك أو الفريق الطبي المتابع لحالتك.",
};

module.exports = {
  detectDistress,
  detectDiagnosisOrDosage,
  detectLanguage,
  HELP_RESOURCES,
  MEDICAL_LIMIT_MESSAGE,
};
