import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  applyDisplaySettings,
  getSettings,
  reloadSettings,
  updateSettings,
} from './settings';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});

test('defaults to School mode, English, and not yet onboarded', () => {
  expect(getSettings()).toEqual(DEFAULT_SETTINGS);
});

test('saves changes on the device and reads them back', () => {
  updateSettings({ mode: 'business', onboarded: true });
  reloadSettings();
  expect(getSettings()).toEqual({ ...DEFAULT_SETTINGS, mode: 'business', onboarded: true });
  expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({ mode: 'business' });
});

test('ignores broken or unknown stored values', () => {
  localStorage.setItem(SETTINGS_KEY, '{"mode":"pirate","onboarded":"yes"}');
  reloadSettings();
  expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  localStorage.setItem(SETTINGS_KEY, 'not json');
  reloadSettings();
  expect(getSettings()).toEqual(DEFAULT_SETTINGS);
});

test('display settings are reflected on the page root for CSS', () => {
  const root = document.createElement('html');
  applyDisplaySettings({ ...DEFAULT_SETTINGS, highContrast: true, largeUi: true }, root);
  expect(root.dataset).toMatchObject({ theme: 'contrast', size: 'large' });
  applyDisplaySettings(DEFAULT_SETTINGS, root);
  expect(root.dataset).toMatchObject({ theme: 'standard', size: 'standard' });
});

test('follows the system "more contrast" preference until the user chooses', () => {
  const original = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: q.includes('contrast') })) as typeof matchMedia;
  try {
    reloadSettings();
    expect(getSettings().highContrast).toBe(true);
    updateSettings({ highContrast: false });
    reloadSettings();
    expect(getSettings().highContrast).toBe(false);
  } finally {
    window.matchMedia = original;
  }
});
