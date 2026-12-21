import { hasDictionary } from './index';

/**
 * Languages the app can be shown in. Names are written in their own script so people can find
 * their language whatever the current UI language is. A language is offered once its dictionary is
 * registered (T13 adds Hindi, Marathi, Tamil and Bengali).
 */
export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'mr', name: 'मराठी' },
  { code: 'ta', name: 'தமிழ்' },
  { code: 'bn', name: 'বাংলা' },
];

export function availableLanguages() {
  return LANGUAGES.filter((l) => hasDictionary(l.code));
}
