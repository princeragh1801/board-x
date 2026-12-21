import { useCallback, useEffect, useState } from 'react';
import { BoardCanvas, type CanvasEngine } from '../canvas';
import { useBoardSession } from '../board/useBoardSession';
import type { BoardSession } from '../board/BoardSession';
import { PageStrip } from './PageStrip';
import { Toolbar } from './Toolbar';
import { useUndoShortcuts } from './useUndoShortcuts';
import { useGestures } from './useGestures';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { GestureFeedback } from './GestureFeedback';
import { useFileImport } from './useFileImport';
import { ImportStatus } from './ImportStatus';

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
  const gestures = useGestures(engine, session);
  const fileImport = useFileImport(engine, session);

  const onCommand = (id: string) => {
    if (id === 'import') fileImport.openPicker();
  };

  useEffect(() => {
    if (import.meta.env.DEV) window.__boardx = { engine, session };
  }, [engine, session]);

  const menuItems = (): MenuItem[] => {
    if (!engine || !session) return [];
    const state = session.getState();
    const selected = engine.getSelectedIds();
    return [
      {
        id: 'undo',
        label: 'tool.undo',
        icon: 'undo',
        disabled: !state.canUndo,
        onSelect: () => session.undo(),
      },
      {
        id: 'redo',
        label: 'tool.redo',
        icon: 'redo',
        disabled: !state.canRedo,
        onSelect: () => session.redo(),
      },
      {
        id: 'select',
        label: 'tool.select',
        icon: 'select',
        onSelect: () => engine.setTool('select'),
      },
      { id: 'add-page', label: 'pages.add', icon: 'plus', onSelect: () => session.addPage() },
      {
        id: 'delete',
        label: 'menu.deleteSelected',
        icon: 'trash',
        danger: true,
        disabled: selected.length === 0,
        onSelect: () => engine.deleteElements(selected),
      },
    ];
  };

  return (
    <main
      className="board-root"
      data-testid="board-root"
      data-engine={engine?.kind ?? 'loading'}
      data-ready={session ? 'true' : 'false'}
    >
      <BoardCanvas onReady={handleReady} />
      {session && engine && <Toolbar engine={engine} session={session} onCommand={onCommand} />}
      {session && <PageStrip session={session} />}
      <GestureFeedback palm={gestures.palm} toast={gestures.toast} />
      <ImportStatus
        dragging={fileImport.dragging}
        progress={fileImport.progress}
        result={fileImport.result}
      />
      {gestures.menu && (
        <ContextMenu
          x={gestures.menu.x}
          y={gestures.menu.y}
          items={menuItems()}
          onClose={gestures.closeMenu}
        />
      )}
    </main>
  );
}
