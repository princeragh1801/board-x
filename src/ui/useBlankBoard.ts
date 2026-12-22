import { useEffect, useState } from 'react';
import type { CanvasEngine } from '../canvas/types';
import type { BoardSession } from '../board/BoardSession';

/** How often to re-check (pages loaded from storage or another device don't raise an event) */
const CHECK_MS = 1000;

/** True while the board is one empty page (nothing drawn yet). */
export function useBlankBoard(engine: CanvasEngine | null, session: BoardSession | null): boolean {
  const [blank, setBlank] = useState(false);
  useEffect(() => {
    if (!engine || !session) return;
    const check = () =>
      setBlank(session.getState().pageIds.length === 1 && engine.elementIds().length === 0);
    check();
    const offScene = engine.onSceneChange(check);
    const offSession = session.subscribe(check);
    const id = setInterval(check, CHECK_MS);
    return () => {
      offScene();
      offSession();
      clearInterval(id);
    };
  }, [engine, session]);
  return blank;
}
