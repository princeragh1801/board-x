import { useSyncExternalStore } from 'react';
import { en, type MessageKey, type Messages } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { ta } from './locales/ta';
import { bn } from './locales/bn';
import { brand } from '../brand';

export type { MessageKey, Messages };

// The first five languages are bundled. The others are loaded when chosen (each is its own small
// file, and every file is cached by the app for offline use, so switching still works offline).
const dictionaries: Record<string, Partial<Messages>> = { en, hi, mr, ta, bn };
const loaders: Record<string, () => Promise<Partial<Messages>>> = {};
for (const [path, load] of Object.entries(
  import.meta.glob<{ default: Partial<Messages> }>('./locales/*.ts'),
)) {
  const code = path.match(/\/(\w+)\.ts$/)![1];
  if (!(code in dictionaries)) loaders[code] = () => load().then((m) => m.default);
}

/** Written right to left */
const RTL = new Set(['ur', 'ks', 'sd']);
export const isRtl = (lang: string) => RTL.has(lang);

let language = 'en';
let second: string | null = null;
let version = 0;
const listeners = new Set<() => void>();

function format(template: string, given?: Record<string, string | number>): string {
  // {app} is the brand's name (OEM white-label): the same in every language
  const vars: Record<string, string | number> = { app: brand.name, ...given };
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  );
}

/** Translate a message key, filling `{name}` placeholders from `vars`. Falls back to English. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  return format(dictionaries[language]?.[key] ?? en[key] ?? key, vars);
}

/**
 * The same message in the second language, for bilingual classrooms; null when there is no
 * second language (or it says the same thing).
 */
export function t2(key: MessageKey, vars?: Record<string, string | number>): string | null {
  if (!second || second === language) return null;
  const template = dictionaries[second]?.[key];
  if (!template) return null;
  const text = format(template, vars);
  return text === t(key, vars) ? null : text;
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

export function getSecondLanguage(): string | null {
  return second;
}

function changed(): void {
  version += 1;
  listeners.forEach((l) => l());
}

/** Load a language's messages if they aren't yet. Resolves false for an unknown language. */
export async function loadDictionary(lang: string): Promise<boolean> {
  if (lang in dictionaries) return true;
  const load = loaders[lang];
  if (!load) return false;
  try {
    dictionaries[lang] = await load();
    return true;
  } catch {
    return false;
  }
}

let wanted = 'en';
let ready: Promise<void> = Promise.resolve();
/**
 * Show the UI in this language. Bundled languages switch at once; the others as soon as their
 * file is loaded (the UI stays in the old language until then, rather than flashing English).
 * `languageReady()` resolves when the switch is done.
 */
export function setLanguage(lang: string): void {
  wanted = lang;
  const apply = () => {
    if (wanted !== lang || lang === language) return;
    language = lang;
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
      document.documentElement.dir = isRtl(lang) ? 'rtl' : 'ltr';
    }
    changed();
  };
  if (lang in dictionaries) {
    apply();
    ready = Promise.resolve();
    return;
  }
  ready = loadDictionary(lang).then((ok) => {
    if (ok) apply();
  });
}

/** Resolves once the last language asked for is shown (or failed to load). */
export function languageReady(): Promise<void> {
  return ready;
}

/** A second language shown next to the first (null for none). */
export function setSecondLanguage(lang: string | null): Promise<void> {
  const next = lang && isAvailable(lang) ? lang : null;
  second = next;
  if (!next) {
    changed();
    return Promise.resolve();
  }
  return loadDictionary(next).then(() => {
    if (second === next) changed();
  });
}

export function hasDictionary(lang: string): boolean {
  return lang in dictionaries;
}

/** Bundled, or can be loaded */
export function isAvailable(lang: string): boolean {
  return lang in dictionaries || lang in loaders;
}

export function registerDictionary(lang: string, messages: Partial<Messages>): void {
  dictionaries[lang] = messages;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const getVersion = () => version;

/** React hook: re-renders the component when the language changes and returns `t`. */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return t;
}
