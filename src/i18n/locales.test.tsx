import { act, render, screen } from '@testing-library/react';
import {
  getSecondLanguage,
  isAvailable,
  languageReady,
  setLanguage,
  setSecondLanguage,
  t,
  t2,
  tp,
} from '.';
import { availableLanguages, LANGUAGES } from './languages';
import { en, type MessageKey, type Messages } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { ta } from './locales/ta';
import { bn } from './locales/bn';
import { ModePicker } from '../ui/ModePicker';

afterEach(async () => {
  setLanguage('en');
  await setSecondLanguage(null);
});

// The languages loaded on demand (T38), read here directly
const lazy = Object.fromEntries(
  Object.entries(
    import.meta.glob<{ default: Messages }>('./locales/*.ts', { eager: true, import: 'default' }),
  )
    .map(([path, dict]) => [path.match(/\/(\w+)\.ts$/)![1], dict as unknown as Messages])
    .filter(([code]) => !['en', 'hi', 'mr', 'ta', 'bn'].includes(code as string)),
) as Record<string, Messages>;

const locales: Record<string, Messages> = { hi, mr, ta, bn, ...lazy };
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const SCRIPT: Record<string, RegExp> = Object.fromEntries(
  LANGUAGES.filter((l) => l.code !== 'en').map((l) => [
    l.code,
    new RegExp(`\\p{Script=${l.script}}`, 'u'),
  ]),
);
// Keys that are the same in every language (brand name, or only numbers and placeholders).
const SAME_EVERYWHERE = new Set<MessageKey>(['app.name', 'toolbar.withShortcut']);

test('English and all 22 scheduled languages are offered, each named in its own script', () => {
  expect(LANGUAGES).toHaveLength(23);
  expect(availableLanguages().map((l) => l.code)).toEqual(LANGUAGES.map((l) => l.code));
  expect(Object.keys(locales).sort()).toEqual(
    LANGUAGES.map((l) => l.code)
      .filter((c) => c !== 'en')
      .sort(),
  );
  for (const l of LANGUAGES) expect(l.name).toMatch(new RegExp(`\\p{Script=${l.script}}`, 'u'));
  expect(LANGUAGES.find((l) => l.code === 'ta')!.name).toBe('தமிழ்');
  expect(isAvailable('xx')).toBe(false);
});

describe.each(Object.entries(locales))('%s dictionary', (code, dict) => {
  const keys = Object.keys(en) as MessageKey[];

  it('has every English key and no extra keys', () => {
    expect(Object.keys(dict).sort()).toEqual([...keys].sort());
  });

  it('keeps the same {placeholders} as English', () => {
    const wrong = keys.filter((k) => placeholders(dict[k]).join() !== placeholders(en[k]).join());
    expect(wrong).toEqual([]);
  });

  it('is actually translated into its script', () => {
    const untranslated = keys.filter((k) => !SAME_EVERYWHERE.has(k) && !SCRIPT[code].test(dict[k]));
    expect(untranslated).toEqual([]);
  });
});

test('switching language changes the UI text and plural forms', () => {
  render(<ModePicker value="school" onChange={() => undefined} />);
  expect(screen.getByRole('radio', { name: /School/ })).toBeInTheDocument();
  act(() => setLanguage('hi'));
  expect(screen.getByRole('radio', { name: /स्कूल/ })).toBeInTheDocument();
  expect(document.documentElement.lang).toBe('hi');
  expect(t('pages.counter', { current: 2, total: 5 })).toBe('पेज 2 / 5');
  expect(tp('import.pages', 1)).toBe('1 पेज जोड़ा गया');
  expect(tp('import.pages', 3)).toBe('3 पेज जोड़े गए');
  act(() => setLanguage('ta'));
  expect(screen.getByRole('radio', { name: /பள்ளி/ })).toBeInTheDocument();
});

test('a language that is not bundled loads when chosen, and right-to-left ones turn the page', async () => {
  setLanguage('gu');
  await languageReady();
  expect(t('tool.typeInLanguage')).toBe(lazy.gu['tool.typeInLanguage']);
  expect(document.documentElement).toHaveAttribute('lang', 'gu');
  expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  setLanguage('ur');
  await languageReady();
  expect(t('pages.add')).toBe(lazy.ur['pages.add']);
  expect(document.documentElement).toHaveAttribute('dir', 'rtl');
  // Plural forms work in loaded languages too
  expect(tp('import.pages', 3)).toBe(lazy.ur['import.pages.other'].replace('{n}', '3'));
  setLanguage('en');
  expect(document.documentElement).toHaveAttribute('dir', 'ltr');
});

test('the last language chosen wins, even if an earlier one loads later', async () => {
  setLanguage('kn');
  setLanguage('hi');
  await new Promise((r) => setTimeout(r, 50));
  expect(t('pages.add')).toBe(hi['pages.add']);
});

test('a second language for bilingual classes', async () => {
  setLanguage('en');
  expect(t2('tool.pen')).toBeNull();
  await setSecondLanguage('pa');
  expect(getSecondLanguage()).toBe('pa');
  expect(t2('tool.pen')).toBe(lazy.pa['tool.pen']);
  expect(t2('app.name')).toBeNull(); // the same in both
  setLanguage('pa');
  await languageReady();
  expect(t2('tool.pen')).toBeNull(); // same as the first language
  await setSecondLanguage('nope');
  expect(getSecondLanguage()).toBeNull();
});
