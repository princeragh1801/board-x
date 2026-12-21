import { act, render, screen } from '@testing-library/react';
import { setLanguage, t, tp } from '.';
import { availableLanguages, LANGUAGES } from './languages';
import { en, type MessageKey } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { ta } from './locales/ta';
import { bn } from './locales/bn';
import { ModePicker } from '../ui/ModePicker';

afterEach(() => setLanguage('en'));

const locales = { hi, mr, ta, bn };
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const SCRIPT: Record<string, RegExp> = {
  hi: /\p{Script=Devanagari}/u,
  mr: /\p{Script=Devanagari}/u,
  ta: /\p{Script=Tamil}/u,
  bn: /\p{Script=Bengali}/u,
};
// Keys that are the same in every language (brand name, or only numbers and placeholders).
const SAME_EVERYWHERE = new Set<MessageKey>(['app.name', 'toolbar.withShortcut']);

test('the first five languages are offered, each named in its own script', () => {
  expect(availableLanguages().map((l) => l.code)).toEqual(['en', 'hi', 'mr', 'ta', 'bn']);
  expect(LANGUAGES.find((l) => l.code === 'ta')!.name).toBe('தமிழ்');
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
