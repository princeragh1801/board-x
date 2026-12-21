import { act, render, screen } from '@testing-library/react';
import { registerDictionary, setLanguage, t, tp, useT } from '.';

afterEach(() => setLanguage('en'));

test('t fills placeholders', () => {
  expect(t('pages.counter', { current: 2, total: 5 })).toBe('Page 2 of 5');
});

test('falls back to English for missing keys', () => {
  registerDictionary('xx', { 'pages.add': 'XX add' });
  setLanguage('xx');
  expect(t('pages.add')).toBe('XX add');
  expect(t('pages.next')).toBe('Next page');
  expect(document.documentElement.lang).toBe('xx');
});

test('useT re-renders on language change', () => {
  registerDictionary('yy', { 'pages.add': 'YY add' });
  function Label() {
    const tr = useT();
    return <span>{tr('pages.add')}</span>;
  }
  render(<Label />);
  expect(screen.getByText('Add page')).toBeInTheDocument();
  act(() => setLanguage('yy'));
  expect(screen.getByText('YY add')).toBeInTheDocument();
});

test('tp picks the plural form', () => {
  expect(tp('import.pages', 1)).toBe('Added 1 page');
  expect(tp('import.pages', 30)).toBe('Added 30 pages');
});
