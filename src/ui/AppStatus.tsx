import { useEffect } from 'react';
import { useT } from '../i18n';
import { applyUpdate, dismissOfflineReady, dismissUpdate, usePwaState } from '../pwa/pwaState';

/** "Ready to work offline" (once) and "A new version is ready — Update now / Later". */
export function AppStatus() {
  const t = useT();
  const { offlineReady, needRefresh } = usePwaState();

  useEffect(() => {
    if (!offlineReady) return;
    const id = window.setTimeout(dismissOfflineReady, 4000);
    return () => window.clearTimeout(id);
  }, [offlineReady]);

  if (needRefresh) {
    return (
      <div className="bx-update bx-panel" role="status" data-testid="update-ready">
        <span>{t('pwa.updateReady')}</span>
        <button className="bx-btn bx-btn--primary" onClick={() => void applyUpdate()}>
          {t('pwa.reload')}
        </button>
        <button className="bx-btn bx-btn--text" onClick={dismissUpdate}>
          {t('pwa.later')}
        </button>
      </div>
    );
  }
  if (offlineReady) {
    return (
      <div className="bx-toast" role="status" data-testid="offline-ready">
        {t('pwa.offlineReady')}
      </div>
    );
  }
  return null;
}
