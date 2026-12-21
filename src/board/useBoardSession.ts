import { useEffect, useState } from 'react';
import type { CanvasEngine } from '../canvas/types';
import { BoardStore } from '../storage/BoardStore';
import { persistToIndexedDb, DEFAULT_BOARD_ID } from '../storage/persistence';
import { BoardSession } from './BoardSession';

/** Opens the locally stored board and keeps it in sync with the canvas. */
export function useBoardSession(engine: CanvasEngine | null, boardId = DEFAULT_BOARD_ID) {
  const [store, setStore] = useState<BoardStore | null>(null);
  const [session, setSession] = useState<BoardSession | null>(null);

  useEffect(() => {
    const s = new BoardStore();
    const persistence = persistToIndexedDb(s.doc, boardId);
    let cancelled = false;
    persistence.ready.then(() => {
      if (!cancelled) setStore(s);
    });
    return () => {
      cancelled = true;
      setStore(null);
      void persistence.destroy();
    };
  }, [boardId]);

  useEffect(() => {
    if (!store || !engine) return;
    const s = new BoardSession(store, engine);
    // The session subscribes to the engine and store, so it must be created in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(s);
    const flush = () => s.flush();
    const onVisibility = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      s.dispose();
      setSession(null);
    };
  }, [store, engine]);

  return session;
}
