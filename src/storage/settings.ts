import { useSyncExternalStore } from 'react';

export type ModeId = 'school' | 'college' | 'business';
export const MODE_IDS: readonly ModeId[] = ['school', 'college', 'business'];

/** Per-device preferences. Kept in localStorage: small, synchronous at startup, works offline. */
export interface Settings {
  mode: ModeId;
  language: string;
  /** The first-launch flow has been finished or skipped */
  onboarded: boolean;
}

export const SETTINGS_KEY = 'boardx.settings';
export const DEFAULT_SETTINGS: Settings = { mode: 'school', language: 'en', onboarded: false };

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    return {
      mode: MODE_IDS.includes(raw.mode as ModeId) ? (raw.mode as ModeId) : DEFAULT_SETTINGS.mode,
      language: typeof raw.language === 'string' ? raw.language : DEFAULT_SETTINGS.language,
      onboarded: raw.onboarded === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let current: Settings | null = null;
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  current ??= load();
  return current;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  current = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    // Storage full or blocked: the setting still applies for this session.
  }
  listeners.forEach((l) => l());
  return current;
}

/** For tests: forget the cached settings so they are re-read from storage. */
export function reloadSettings(): void {
  current = null;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}
