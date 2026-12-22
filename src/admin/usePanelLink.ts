import { useEffect, useSyncExternalStore } from 'react';
import {
  HEARTBEAT_MS,
  countUsage,
  getPanelLink,
  onPanelLinkChange,
  reportUsage,
  type PanelLink,
} from './panelLink';

let cached: { raw: string | null; link: PanelLink | null } = { raw: null, link: null };
function snapshot(): PanelLink | null {
  const link = getPanelLink();
  const raw = link ? JSON.stringify(link) : null;
  if (raw !== cached.raw) cached = { raw, link };
  return cached.link;
}

/** The school this board belongs to, if any; counts its use and reports it now and then. */
export function usePanelLink(): PanelLink | null {
  const link = useSyncExternalStore(onPanelLinkChange, snapshot, snapshot);
  const enrolled = !!link;
  useEffect(() => {
    if (!enrolled) return;
    countUsage('boards');
    const report = () => {
      if (navigator.onLine !== false) void reportUsage(__APP_VERSION__);
    };
    report();
    // A minute counts when the board is on screen
    const minute = setInterval(() => {
      if (document.visibilityState === 'visible') countUsage('minutes');
    }, 60_000);
    const beat = setInterval(report, HEARTBEAT_MS);
    window.addEventListener('online', report);
    return () => {
      clearInterval(minute);
      clearInterval(beat);
      window.removeEventListener('online', report);
    };
  }, [enrolled]);
  return link;
}
