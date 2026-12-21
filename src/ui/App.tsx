import { useCallback, useState } from 'react';
import { BoardCanvas, type CanvasEngine } from '../canvas';

declare global {
  interface Window {
    __boardx?: { engine: CanvasEngine | null };
  }
}

export function App() {
  const [engine, setEngine] = useState<CanvasEngine | null>(null);
  const handleReady = useCallback((e: CanvasEngine) => {
    setEngine(e);
    if (import.meta.env.DEV) window.__boardx = { engine: e };
  }, []);

  return (
    <main className="board-root" data-testid="board-root" data-engine={engine?.kind ?? 'loading'}>
      <BoardCanvas onReady={handleReady} />
    </main>
  );
}
