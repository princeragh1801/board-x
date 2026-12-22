import { useEffect, useRef, useState } from 'react';
import { Excalidraw } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
import './excalidraw-overrides.css';
import { ExcalidrawEngine } from './ExcalidrawEngine';
import type { CanvasEngine } from './types';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}

// Serve Excalidraw fonts from our own origin so the board works offline.
if (typeof window !== 'undefined') {
  window.EXCALIDRAW_ASSET_PATH = `${import.meta.env.BASE_URL}excalidraw/`;
}

export interface BoardCanvasProps {
  onReady: (engine: CanvasEngine) => void;
  theme?: 'light' | 'dark';
  /** Start with graph paper behind the page (read once, when the canvas opens) */
  graphPaper?: boolean;
}

/** Full-screen drawing surface. Opens with the pen ready; no login, no dialogs. */
export function BoardCanvas({ onReady, theme = 'light', graphPaper = false }: BoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    if (!api) return;
    const engine = new ExcalidrawEngine(api, containerRef.current);
    onReadyRef.current(engine);
    return () => engine.dispose();
  }, [api]);

  return (
    <div ref={containerRef} className="bx-canvas" data-testid="board-canvas">
      <Excalidraw
        excalidrawAPI={setApi}
        theme={theme}
        initialData={{
          appState: {
            activeTool: { type: 'freedraw' } as never,
            gridModeEnabled: graphPaper,
            gridSize: 20,
            gridStep: 5,
          },
        }}
        handleKeyboardGlobally={false}
        detectScroll={false}
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: false,
            clearCanvas: false,
            export: false,
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: false,
            saveAsImage: false,
          },
          tools: { image: false },
        }}
      />
    </div>
  );
}
