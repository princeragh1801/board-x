import { useCallback, useEffect, useState } from 'react';
import { BoardCanvas, type CanvasEngine } from '../canvas';
import { useBoardSession } from '../board/useBoardSession';
import type { BoardSession } from '../board/BoardSession';
import { PageStrip } from './PageStrip';
import { Toolbar } from './Toolbar';
import { useUndoShortcuts } from './useUndoShortcuts';

declare global {
  interface Window {
    __boardx?: { engine: CanvasEngine | null; session?: BoardSession | null };
  }
}

export function App() {
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  const session = useBoardSession(engine);
  const handleReady = useCallback((e: CanvasEngine) => setEngine(e), []);
  useUndoShortcuts(session);

  useEffect(() => {
    if (import.meta.env.DEV) window.__boardx = { engine, session };
  }, [engine, session]);

  return (
    <main
      className="board-root"
      data-testid="board-root"
      data-engine={engine?.kind ?? 'loading'}
      data-ready={session ? 'true' : 'false'}
    >
      <BoardCanvas onReady={handleReady} />
      {session && engine && <Toolbar engine={engine} session={session} />}
      {session && <PageStrip session={session} />}
    </main>
  );
}
