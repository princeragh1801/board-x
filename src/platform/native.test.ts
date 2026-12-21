import { nativeShell } from './native';

const fakeWindow = (globals: object) => globals as unknown as Window;

test('a plain browser tab is not a native shell', () => {
  expect(nativeShell(fakeWindow({}))).toBeNull();
  expect(nativeShell(window)).toBeNull();
});

test('the Capacitor Android app is detected only when native', () => {
  expect(nativeShell(fakeWindow({ Capacitor: { isNativePlatform: () => true } }))).toBe('android');
  // Capacitor's web fallback also defines the global, but is not native
  expect(nativeShell(fakeWindow({ Capacitor: { isNativePlatform: () => false } }))).toBeNull();
});

test('the Tauri Windows app is detected', () => {
  expect(nativeShell(fakeWindow({ __TAURI_INTERNALS__: {} }))).toBe('windows');
});
