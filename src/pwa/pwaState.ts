import { useSyncExternalStore } from 'react';
import { nativeShell } from '../platform/native';

/** Install and update state of the offline app, shared with the UI. */
export interface PwaState {
  /** Everything needed to work offline has been downloaded */
  offlineReady: boolean;
  /** A new version is waiting; `applyUpdate` switches to it */
  needRefresh: boolean;
  /** The browser offered an install prompt we can show */
  canInstall: boolean;
  /** Running as an installed app (fullscreen or standalone window) */
  installed: boolean;
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let state: PwaState = {
  offlineReady: false,
  needRefresh: false,
  canInstall: false,
  installed: false,
};
let updater: (() => Promise<void>) | null = null;
let installPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function getPwaState(): PwaState {
  return state;
}

export function usePwaState(): PwaState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getPwaState,
    getPwaState,
  );
}

export function isRunningInstalled(): boolean {
  if (nativeShell()) return true; // the Android or Windows app
  return (
    typeof window.matchMedia === 'function' &&
    ['fullscreen', 'standalone', 'minimal-ui'].some(
      (m) => window.matchMedia(`(display-mode: ${m})`).matches,
    )
  );
}

/** Called by the service worker registration. */
export const pwaEvents = {
  offlineReady: () => set({ offlineReady: true }),
  needRefresh: (update: () => Promise<void>) => {
    updater = update;
    set({ needRefresh: true });
  },
};

export async function applyUpdate(): Promise<void> {
  set({ needRefresh: false });
  await updater?.();
}

export function dismissUpdate(): void {
  set({ needRefresh: false });
}

export function dismissOfflineReady(): void {
  set({ offlineReady: false });
}

/** Show the browser's install prompt. Returns false when the browser hasn't offered one. */
export async function promptInstall(): Promise<boolean> {
  if (!installPrompt) return false;
  const prompt = installPrompt;
  installPrompt = null;
  set({ canInstall: false });
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  if (outcome === 'accepted') set({ installed: true });
  return true;
}

/** Listen for the browser's install offer and for the app being installed. */
export function watchInstall(target: Window = window): void {
  set({ installed: isRunningInstalled() });
  target.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own "Install app" in More instead of a mini-bar
    installPrompt = e as InstallPromptEvent;
    set({ canInstall: true });
  });
  target.addEventListener('appinstalled', () => {
    installPrompt = null;
    set({ canInstall: false, installed: true });
  });
}

/** For tests. */
export function resetPwaState(): void {
  state = { offlineReady: false, needRefresh: false, canInstall: false, installed: false };
  updater = null;
  installPrompt = null;
}
