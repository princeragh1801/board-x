import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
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
  expect(getSettings()).toEqual({ mode: 'business', language: 'en', onboarded: true });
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
