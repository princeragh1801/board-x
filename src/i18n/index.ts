import { useSyncExternalStore } from 'react';
import { en, type MessageKey, type Messages } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { ta } from './locales/ta';
import { bn } from './locales/bn';

export type { MessageKey, Messages };

// All five languages are bundled (about 15 KB each) so switching works offline.
const dictionaries: Record<string, Partial<Messages>> = { en, hi, mr, ta, bn };
let language = 'en';
const listeners = new Set<() => void>();

/** Translate a message key, filling `{name}` placeholders from `vars`. Falls back to English. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionaries[language]?.[key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  );
}

/** Keys that have `.one` / `.other` (etc.) plural forms, given without the suffix. */
type PluralBase<K> = K extends `${infer B}.other` ? B : never;
export type PluralKey = PluralBase<MessageKey>;

/** Translate with the plural form that fits `n` in the current language (`{n}` is filled in). */
export function tp(key: PluralKey, n: number, vars?: Record<string, string | number>): string {
  const category = new Intl.PluralRules(language).select(n);
  const dict = dictionaries[language] ?? {};
  const full = `${key}.${category}` as MessageKey;
  const chosen = (full in dict || full in en ? full : `${key}.other`) as MessageKey;
  return t(chosen, { n, ...vars });
}

export function getLanguage(): string {
  return language;
}

export function setLanguage(lang: string): void {
  if (lang === language) return;
  language = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((l) => l());
}

export function hasDictionary(lang: string): boolean {
  return lang in dictionaries;
}

export function registerDictionary(lang: string, messages: Partial<Messages>): void {
  dictionaries[lang] = messages;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** React hook: re-renders the component when the language changes and returns `t`. */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, getLanguage, getLanguage);
  return t;
}
