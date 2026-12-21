/** The native package the web app is running inside, if any. */
export type NativeShell = 'android' | 'windows';

interface ShellGlobals {
  Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  __TAURI_INTERNALS__?: unknown;
}

/**
 * Which native shell hosts the app: the Capacitor Android app, the Tauri Windows app, or none
 * (a browser tab or installed web app). Both shells inject a global before our code runs.
 */
export function nativeShell(win: Window = window): NativeShell | null {
  const g = win as unknown as ShellGlobals;
  if (g.Capacitor?.isNativePlatform?.()) return 'android';
  if (g.__TAURI_INTERNALS__) return 'windows';
  return null;
}
