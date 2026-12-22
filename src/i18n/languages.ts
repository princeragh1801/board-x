import { isAvailable } from './index';

export interface Language {
  code: string;
  /** In its own script, so people can find their language whatever the UI language is */
  name: string;
  /** Its name in English (for search and for people helping) */
  english: string;
  /** Unicode script of its letters */
  script: string;
}

/**
 * Languages the app can be shown in: English and the 22 languages of the Eighth Schedule of the
 * Constitution of India. The first five are bundled (T13); the rest load when chosen (T38).
 * Scripts: Santali in Ol Chiki, Manipuri in Meetei Mayek, Kashmiri and Sindhi in Perso-Arabic
 * (the scripts their states use in schools; see PROGRESS T38).
 */
export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', english: 'English', script: 'Latin' },
  { code: 'hi', name: 'हिन्दी', english: 'Hindi', script: 'Devanagari' },
  { code: 'mr', name: 'मराठी', english: 'Marathi', script: 'Devanagari' },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil', script: 'Tamil' },
  { code: 'bn', name: 'বাংলা', english: 'Bengali', script: 'Bengali' },
  { code: 'as', name: 'অসমীয়া', english: 'Assamese', script: 'Bengali' },
  { code: 'brx', name: 'बड़ो', english: 'Bodo', script: 'Devanagari' },
  { code: 'doi', name: 'डोगरी', english: 'Dogri', script: 'Devanagari' },
  { code: 'gu', name: 'ગુજરાતી', english: 'Gujarati', script: 'Gujarati' },
  { code: 'kn', name: 'ಕನ್ನಡ', english: 'Kannada', script: 'Kannada' },
  { code: 'ks', name: 'کٲشُر', english: 'Kashmiri', script: 'Arabic' },
  { code: 'kok', name: 'कोंकणी', english: 'Konkani', script: 'Devanagari' },
  { code: 'mai', name: 'मैथिली', english: 'Maithili', script: 'Devanagari' },
  { code: 'ml', name: 'മലയാളം', english: 'Malayalam', script: 'Malayalam' },
  { code: 'mni', name: 'ꯃꯤꯇꯩꯂꯣꯟ', english: 'Manipuri', script: 'Meetei_Mayek' },
  { code: 'ne', name: 'नेपाली', english: 'Nepali', script: 'Devanagari' },
  { code: 'or', name: 'ଓଡ଼ିଆ', english: 'Odia', script: 'Oriya' },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', english: 'Punjabi', script: 'Gurmukhi' },
  { code: 'sa', name: 'संस्कृतम्', english: 'Sanskrit', script: 'Devanagari' },
  { code: 'sat', name: 'ᱥᱟᱱᱛᱟᱲᱤ', english: 'Santali', script: 'Ol_Chiki' },
  { code: 'sd', name: 'سنڌي', english: 'Sindhi', script: 'Arabic' },
  { code: 'te', name: 'తెలుగు', english: 'Telugu', script: 'Telugu' },
  { code: 'ur', name: 'اردو', english: 'Urdu', script: 'Arabic' },
];

export function availableLanguages(): Language[] {
  return LANGUAGES.filter((l) => isAvailable(l.code));
}

export function languageInfo(code: string): Language | undefined {
  return LANGUAGES.find((l) => l.code === code);
}
