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
import { ScreenShade } from '../tools/annotation/ScreenShade';
import { Spotlight } from '../tools/annotation/Spotlight';
import { Magnifier } from '../tools/annotation/Magnifier';
import { insertRevealCard } from '../tools/annotation/revealCard';
import { Widget } from '../tools/classroom/Widget';
import { CLASSROOM_WIDGETS, isClassroomWidget } from '../tools/classroom/widgets';
import { modeTools } from '../tools/modes';
import { setLanguage, t, type MessageKey } from '../i18n';
import { applyDisplaySettings, updateSettings, useSettings } from '../storage/settings';
import { ModeDialog } from './ModePicker';
import { Onboarding } from './Onboarding';
import { LanguageDialog } from './LanguagePicker';
import { AccessibilityDialog } from './AccessibilityDialog';
import { useToolShortcuts } from './useToolShortcuts';
import { speak, speechSupported } from '../tools/accessibility/speech';

type Overlay = 'shade' | 'spotlight' | 'magnifier';
const OVERLAYS: readonly string[] = ['shade', 'spotlight', 'magnifier'];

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

  const settings = useSettings();
  const [modeDialog, setModeDialog] = useState(false);
  const closeModeDialog = useCallback(() => setModeDialog(false), []);
  const [a11yDialog, setA11yDialog] = useState(false);
  const closeA11yDialog = useCallback(() => setA11yDialog(false), []);
  useEffect(() => applyDisplaySettings(settings), [settings]);
  useToolShortcuts(engine, session);

  // Short message at the top of the screen (e.g. "Select some text first").
  const [notice, setNotice] = useState<MessageKey | null>(null);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 2500);
    return () => window.clearTimeout(id);
  }, [notice]);
  const readAloud = () => {
    if (!engine) return;
    if (!speechSupported()) setNotice('speech.unavailable');
    else if (!speak(engine.getSelectedText(), settings.language)) setNotice('speech.nothing');
  };

  const [languageDialog, setLanguageDialog] = useState(false);
  const closeLanguageDialog = useCallback(() => setLanguageDialog(false), []);
  const chooseLanguage = (language: string) => {
    updateSettings({ language });
    setLanguage(language);
  };

  const [overlays, setOverlays] = useState<ReadonlySet<Overlay>>(new Set());
  const toggleOverlay = (o: Overlay) =>
    setOverlays((prev) => {
      const next = new Set(prev);
      if (next.has(o)) next.delete(o);
      else next.add(o);
      return next;
    });
  const closeOverlay = (o: Overlay) =>
    setOverlays((prev) => new Set([...prev].filter((x) => x !== o)));
  // Open classroom widgets in the order they were opened (render order stays stable so a drag is
  // never interrupted) and their stacking order (last = on top).
  const [widgets, setWidgets] = useState<string[]>([]);
  const [stack, setStack] = useState<string[]>([]);
  const raiseWidget = (id: string) =>
    setStack((prev) =>
      prev[prev.length - 1] === id ? prev : [...prev.filter((w) => w !== id), id],
    );
  const openWidget = (id: string) => {
    setWidgets((prev) => (prev.includes(id) ? prev : [...prev, id]));
    raiseWidget(id);
  };
  const closeWidget = (id: string) => {
    setWidgets((prev) => prev.filter((w) => w !== id));
    setStack((prev) => prev.filter((w) => w !== id));
  };
  const getSurface = useCallback(() => engine?.getRenderSurface() ?? null, [engine]);

  const onCommand = (id: string) => {
    if (id === 'import') fileImport.openPicker();
    else if (id === 'reveal-card' && engine) insertRevealCard(engine);
    else if (OVERLAYS.includes(id)) toggleOverlay(id as Overlay);
    else if (isClassroomWidget(id)) openWidget(id);
    else if (id === 'mode') setModeDialog(true);
    else if (id === 'language') setLanguageDialog(true);
    else if (id === 'accessibility') setA11yDialog(true);
    else if (id === 'read-aloud') readAloud();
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
      ...(engine.getSelectedText().trim()
        ? [
            {
              id: 'read-aloud',
              label: 'tool.readAloud' as const,
              icon: 'speaker' as const,
              onSelect: readAloud,
            },
          ]
        : []),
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
      {overlays.has('shade') && <ScreenShade onClose={() => closeOverlay('shade')} />}
      {overlays.has('spotlight') && <Spotlight onClose={() => closeOverlay('spotlight')} />}
      {overlays.has('magnifier') && (
        <Magnifier getSurface={getSurface} onClose={() => closeOverlay('magnifier')} />
      )}
      {widgets.map((id, i) => {
        const def = CLASSROOM_WIDGETS[id];
        return (
          <Widget
            key={id}
            id={id}
            title={def.title}
            icon={def.icon}
            width={def.width}
            initial={widgetStart(def.width, i)}
            onClose={() => closeWidget(id)}
            onFocus={() => raiseWidget(id)}
            zIndex={30 + Math.max(0, stack.indexOf(id))}
          >
            <def.Component />
          </Widget>
        );
      })}
      {session && engine && (
        <Toolbar
          engine={engine}
          session={session}
          tools={modeTools(settings.mode)}
          onCommand={onCommand}
        />
      )}
      {session && <PageStrip session={session} />}
      <GestureFeedback palm={gestures.palm} toast={gestures.toast} />
      <ImportStatus
        dragging={fileImport.dragging}
        progress={fileImport.progress}
        result={fileImport.result}
      />
      {modeDialog && (
        <ModeDialog
          value={settings.mode}
          onChange={(mode) => updateSettings({ mode })}
          onClose={closeModeDialog}
        />
      )}
      {a11yDialog && <AccessibilityDialog onClose={closeA11yDialog} />}
      {notice && (
        <div className="bx-toast" role="status" data-testid="notice">
          {t(notice)}
        </div>
      )}
      {languageDialog && (
        <LanguageDialog
          value={settings.language}
          onChange={chooseLanguage}
          onClose={closeLanguageDialog}
        />
      )}
      {session && engine && !settings.onboarded && (
        <Onboarding
          engine={engine}
          session={session}
          mode={settings.mode}
          language={settings.language}
          onMode={(mode) => updateSettings({ mode })}
          onLanguage={chooseLanguage}
          onFinish={() => updateSettings({ onboarded: true })}
        />
      )}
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

/** New widgets open near the middle, each a little lower and to the right of the last. */
function widgetStart(width: number, i: number) {
  return {
    x: Math.round(window.innerWidth / 2 - width / 2 + i * 32),
    y: Math.round(Math.max(16, window.innerHeight * 0.12) + i * 32),
  };
}
