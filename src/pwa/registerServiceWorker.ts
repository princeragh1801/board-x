import { registerSW } from 'virtual:pwa-register';
import { pwaEvents, watchInstall } from './pwaState';

/**
 * Register the service worker that makes the app work offline (production builds only). Updates
 * wait for the user to choose "Update now", so the board never reloads in the middle of a lesson.
 */
export function registerServiceWorker(): void {
  watchInstall();
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const update = registerSW({
    immediate: true,
    onOfflineReady: pwaEvents.offlineReady,
    onNeedRefresh: () => pwaEvents.needRefresh(() => update(true)),
  });
}
