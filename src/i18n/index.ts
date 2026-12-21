import { useSyncExternalStore } from 'react';
import { en, type MessageKey, type Messages } from './locales/en';

export type { MessageKey, Messages };

const dictionaries: Record<string, Partial<Messages>> = { en };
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

export function getLanguage(): string {
  return language;
}

export function setLanguage(lang: string): void {
  if (lang === language) return;
  language = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((l) => l());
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
