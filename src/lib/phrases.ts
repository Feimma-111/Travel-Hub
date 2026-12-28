/** "Please take me to this address", ready with no signal. Always editable. */
const PHRASES: Record<string, string> = {
  ar: 'من فضلك خذني إلى هذا العنوان.',
  bg: 'Моля, закарайте ме на този адрес.',
  cs: 'Prosím, odvezte mě na tuto adresu.',
  da: 'Kør mig venligst til denne adresse.',
  de: 'Bitte bringen Sie mich zu dieser Adresse.',
  el: 'Παρακαλώ, πηγαίνετέ με σε αυτή τη διεύθυνση.',
  en: 'Please take me to this address.',
  es: 'Por favor, lléveme a esta dirección.',
  fi: 'Viekää minut tähän osoitteeseen, kiitos.',
  fr: 'Emmenez-moi à cette adresse, s’il vous plaît.',
  he: 'נא להסיע אותי לכתובת הזו.',
  hi: 'कृपया मुझे इस पते पर ले चलिए।',
  hr: 'Molim Vas, odvezite me na ovu adresu.',
  hu: 'Kérem, vigyen erre a címre.',
  id: 'Tolong antar saya ke alamat ini.',
  it: 'Per favore, mi porti a questo indirizzo.',
  ja: 'この住所までお願いします。',
  ko: '이 주소로 가 주세요.',
  ms: 'Tolong hantar saya ke alamat ini.',
  nb: 'Vennligst kjør meg til denne adressen.',
  nl: 'Kunt u mij naar dit adres brengen, alstublieft?',
  pl: 'Proszę zawieźć mnie pod ten adres.',
  pt: 'Por favor, leve-me a este endereço.',
  ro: 'Vă rog să mă duceți la această adresă.',
  ru: 'Пожалуйста, отвезите меня по этому адресу.',
  sk: 'Prosím, odvezte ma na túto adresu.',
  sl: 'Prosim, peljite me na ta naslov.',
  sr: 'Молим Вас, одвезите ме на ову адресу.',
  sv: 'Kör mig till den här adressen, tack.',
  th: 'กรุณาไปส่งตามที่อยู่นี้',
  tr: 'Lütfen beni bu adrese götürün.',
  uk: 'Будь ласка, відвезіть мене за цією адресою.',
  vi: 'Vui lòng đưa tôi đến địa chỉ này.',
  'zh-Hans': '请送我到这个地址。',
  'zh-Hant': '請載我到這個地址。',
};

const SPOKEN: Record<string, string> = {
  AT: 'de', DE: 'de', LI: 'de', CH: 'de fr it', LU: 'fr de', BE: 'nl fr', NL: 'nl', FR: 'fr', MC: 'fr',
  ES: 'es', MX: 'es', AR: 'es', CL: 'es', CO: 'es', PE: 'es', EC: 'es', UY: 'es', BO: 'es', PY: 'es', CR: 'es',
  PA: 'es', GT: 'es', CU: 'es', DO: 'es', HN: 'es', NI: 'es', SV: 'es', VE: 'es', AD: 'es fr',
  PT: 'pt', BR: 'pt', IT: 'it', SM: 'it', HU: 'hu', CZ: 'cs', SK: 'sk', PL: 'pl', SI: 'sl', HR: 'hr', RS: 'sr',
  BA: 'hr sr', ME: 'sr', RO: 'ro', MD: 'ro', BG: 'bg', GR: 'el', CY: 'el tr', TR: 'tr', RU: 'ru', BY: 'ru', KZ: 'ru',
  KG: 'ru', UA: 'uk', DK: 'da', SE: 'sv', NO: 'nb', FI: 'fi sv', JP: 'ja', KR: 'ko', CN: 'zh-Hans', SG: 'en zh-Hans ms',
  TW: 'zh-Hant', HK: 'zh-Hant en', MO: 'zh-Hant pt', TH: 'th', VN: 'vi', ID: 'id', MY: 'ms en', IN: 'hi en', IL: 'he ar',
  AE: 'ar en', SA: 'ar', EG: 'ar', JO: 'ar', MA: 'ar fr', TN: 'ar fr', QA: 'ar en', OM: 'ar', KW: 'ar', BH: 'ar', LB: 'ar fr',
};

const names = new Intl.DisplayNames(['en'], { type: 'language' });
export const languageName = (lang: string): string => (lang ? (names.of(lang) ?? lang) : '');

export const languages = Object.keys(PHRASES)
  .map((code) => ({ code, name: languageName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Languages a driver there is likely to read. */
export const languagesFor = (country: string): string[] => SPOKEN[country]?.split(' ') ?? [];
export const phraseFor = (lang: string): string => PHRASES[lang] ?? '';
