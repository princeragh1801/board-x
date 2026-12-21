import { registerSW } from 'virtual:pwa-register';
import { pwaEvents, watchInstall } from './pwaState';
import { nativeShell } from '../platform/native';

/**
 * Register the service worker that makes the app work offline (production builds only). Updates
 * wait for the user to choose "Update now", so the board never reloads in the middle of a lesson.
 * The Android and Windows apps carry their files inside the package, so they skip it.
 */
export function registerServiceWorker(): void {
  watchInstall();
  if (!import.meta.env.PROD || nativeShell() || !('serviceWorker' in navigator)) return;
  const update = registerSW({
    immediate: true,
    onOfflineReady: pwaEvents.offlineReady,
    onNeedRefresh: () => pwaEvents.needRefresh(() => update(true)),
  });
}
