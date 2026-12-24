import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { CanvasEngine, InkStyle, ToolId } from '../canvas/types';
import type { BoardSession } from '../board/BoardSession';
import { getSecondLanguage, t2, useT, type MessageKey } from '../i18n';
import { en } from '../i18n/locales/en';
import { allTools, getTool, searchTools, SHAPE_TOOLS, type ToolDef } from '../tools/registry';
import { clampPosition, followPosition, type Point } from './followPosition';
import { Icon } from './icons';
import { loadToolbarPrefs, saveToolbarPrefs } from './toolbarPrefs';
import { OptionsBar } from './OptionsBar';
import { isTyping, shortcutFor } from './useToolShortcuts';

/**
 * Always on the toolbar in every mode, next to undo and redo (not counted in a mode's 8 tools):
 * the hand moves the board.
 */
export const FIXED_TOOLS: readonly string[] = ['hand'];

export const DEFAULT_TOOLBAR: readonly string[] = [
  'pen',
  'highlighter',
  'eraser',
  'shapes',
  'text',
  'select',
];

export const BLACK_INK = '#1e1e1e';
export const WHITE_INK = '#ffffff';

export const PEN_COLORS: { color: string; label: MessageKey }[] = [
  { color: BLACK_INK, label: 'color.black' },
  { color: '#1971c2', label: 'color.blue' },
  { color: '#e03131', label: 'color.red' },
  { color: '#2f9e44', label: 'color.green' },
  { color: '#f08c00', label: 'color.orange' },
  { color: '#9c36b5', label: 'color.purple' },
];

const PEN_WIDTHS: InkStyle['width'][] = [1, 2, 4];
const FOLLOW_DELAY_MS = 700;

type Popover = 'pen' | 'shapes' | 'more' | null;

interface Props {
  engine: CanvasEngine;
  session: BoardSession;
  /** Tool ids shown directly on the toolbar ('shapes' is the shapes group). */
  tools?: readonly string[];
  /** Called for tools the toolbar doesn't handle itself (widgets, import…). */
  onCommand?: (toolId: string) => void;
  /** A dark board (chalkboard): white ink instead of black */
  darkBoard?: boolean;
}

/**
 * Small floating toolbar. It stays where it is put: drag it by its handle anywhere (remembered),
 * or minimize it to one button. "Toolbar follows my hand" in More makes it move to the screen
 * edge nearest the hand after each stroke instead (handy on a tall panel); dragging stops that.
 */
export function Toolbar({
  engine,
  session,
  tools = DEFAULT_TOOLBAR,
  onCommand,
  darkBoard = false,
}: Props) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<ToolId>(engine.getTool());
  const [ink, setInk] = useState<InkStyle>(engine.getInkStyle());
  const [popover, setPopover] = useState<Popover>(null);
  const [searchByKeyboard, setSearchByKeyboard] = useState(false);
  const [prefs] = useState(loadToolbarPrefs);
  const [pos, setPos] = useState<Point>(prefs.pos ?? { x: 12, y: 120 });
  const [follow, setFollowState] = useState(prefs.follow);
  const [minimized, setMinimizedState] = useState(prefs.minimized);
  const setFollow = (on: boolean) => {
    setFollowState(on);
    saveToolbarPrefs({ follow: on });
  };
  const setMinimized = (on: boolean) => {
    setPopover(null);
    setMinimizedState(on);
    saveToolbarPrefs({ minimized: on });
  };
  const pages = useSyncExternalStore(
    (cb) => session.subscribe(cb),
    () => session.getState(),
  );

  useEffect(() => engine.onToolChange(setTool), [engine]);

  const size = useCallback(() => {
    const r = ref.current?.getBoundingClientRect();
    return { width: r?.width || 64, height: r?.height || 480 };
  }, []);
  const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

  // Start where it was left, or vertically centred on the left edge.
  useLayoutEffect(() => {
    const s = size();
    const start = prefs.pos ?? { x: 12, y: (window.innerHeight - s.height) / 2 };
    // Needs the measured toolbar size, so it runs after layout.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPos(clampPosition(start, s, viewport()));
  }, [size, prefs]);

  // Expanding at the bottom of the screen: keep the whole toolbar on screen
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPos((p) => clampPosition(p, size(), viewport()));
  }, [minimized, size]);

  // On a dark board black ink disappears: swap the default black for white (and back)
  useEffect(() => {
    const from = darkBoard ? BLACK_INK : WHITE_INK;
    if (engine.getInkStyle().color !== from) return;
    engine.setInkStyle({ color: darkBoard ? WHITE_INK : BLACK_INK });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInk(engine.getInkStyle());
  }, [darkBoard, engine]);

  // Follow the hand: after a pause, move next to where the user last worked.
  useEffect(() => {
    const el = engine.getInputElement();
    if (!el || !follow) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onDown = () => clearTimeout(timer);
    const onUp = (e: PointerEvent) => {
      clearTimeout(timer);
      const hand = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => setPos(followPosition(hand, size(), viewport())), FOLLOW_DELAY_MS);
    };
    el.addEventListener('pointerdown', onDown, true);
    el.addEventListener('pointerup', onUp, true);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('pointerup', onUp, true);
    };
  }, [engine, follow, size]);

  // Keep it on screen when the window resizes.
  useEffect(() => {
    const onResize = () => setPos((p) => clampPosition(p, size(), viewport()));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [size]);

  const run = (def: ToolDef) => {
    setPopover(null);
    if (def.kind === 'canvas' && def.canvasTool) {
      engine.setTool(def.canvasTool);
      setTool(def.canvasTool);
    } else if (def.id === 'undo') session.undo();
    else if (def.id === 'redo') session.redo();
    else if (def.id === 'follow-hand') setFollow(!follow);
    else onCommand?.(def.id);
  };

  const pressTool = (def: ToolDef) => {
    // Tapping the active pen again opens its colour and size choices.
    if (def.id === 'pen' && tool === 'pen') {
      setPopover(popover === 'pen' ? null : 'pen');
      return;
    }
    run(def);
  };

  /** A button for one tool (mode tools and the fixed ones) */
  const toolButton = (id: string) => {
    const def = getTool(id);
    if (!def) return null;
    const active = def.kind === 'canvas' && def.canvasTool === tool;
    return (
      <button
        key={id}
        className="bx-btn"
        aria-label={t(def.label)}
        title={tip(id, t(def.label), def.label)}
        aria-keyshortcuts={shortcutFor(id)}
        aria-pressed={def.kind === 'canvas' ? active : undefined}
        onClick={() => pressTool(def)}
        data-tool={id}
      >
        <Icon name={def.icon} />
        {id === 'pen' && <span className="bx-toolbar__swatch" style={{ background: ink.color }} />}
      </button>
    );
  };

  const setInkStyle = (style: Partial<InkStyle>) => {
    engine.setInkStyle(style);
    setInk(engine.getInkStyle());
    if (tool !== 'pen') {
      engine.setTool('pen');
      setTool('pen');
    }
  };

  // Drag by the handle.
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const onGripDown = (e: React.PointerEvent) => {
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    try {
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } catch {
      // No such pointer (synthetic events): the drag still works while over the handle.
    }
  };
  const onGripMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setPos(
      clampPosition(
        { x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy },
        size(),
        viewport(),
      ),
    );
  };
  const onGripUp = () => {
    if (drag.current) {
      if (follow) setFollow(false);
      saveToolbarPrefs({ pos });
    }
    drag.current = null;
  };

  const onRightHalf = pos.x > window.innerWidth / 2;
  // On a dark board the first colour is white instead of black
  const penColors = darkBoard
    ? PEN_COLORS.map((c) =>
        c.color === BLACK_INK ? { color: WHITE_INK, label: 'color.white' as MessageKey } : c,
      )
    : PEN_COLORS;
  const shapeActive = SHAPE_TOOLS.includes(tool);

  // "/" opens the tool search from anywhere (unless typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      setSearchByKeyboard(true);
      setPopover('more');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Arrow keys move between toolbar buttons; Escape closes an open popover. */
  const onToolbarKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && popover) {
      setPopover(null);
      return;
    }
    const bar = ref.current;
    if (!bar || (e.target as HTMLElement).parentElement !== bar) return;
    const keys: Record<string, number> = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
    };
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)')];
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    let next = -1;
    if (e.key in keys) next = (i + keys[e.key] + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    if (next < 0) return;
    e.preventDefault();
    buttons[next].focus();
  };

  /** Tooltip with the keyboard shortcut, e.g. "Pen (P)". */
  const tip = (id: string, label: string, key2?: MessageKey) => {
    const key = shortcutFor(id);
    // Bilingual classes: the name in the second language too
    const second = key2 && t2(key2);
    const both = second ? `${label} · ${second}` : label;
    return key ? t('toolbar.withShortcut', { tool: both, key }) : both;
  };

  return (
    <div
      ref={ref}
      className={`bx-toolbar bx-panel${onRightHalf ? ' is-right' : ''}${minimized ? ' is-minimized' : ''}`}
      style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t('toolbar.label')}
      data-testid="toolbar"
      data-follow={follow ? 'true' : 'false'}
      data-minimized={minimized ? 'true' : 'false'}
      onKeyDown={onToolbarKey}
    >
      <button
        className="bx-btn bx-toolbar__grip"
        aria-label={t('toolbar.drag')}
        title={t('toolbar.drag')}
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        data-testid="toolbar-grip"
      >
        <Icon name="grip" />
      </button>

      {minimized ? (
        <button
          className="bx-btn bx-toolbar__expand"
          aria-label={t('toolbar.expand')}
          title={t('toolbar.expand')}
          onClick={() => setMinimized(false)}
          data-testid="toolbar-expand"
        >
          <Icon name="toolbarExpand" />
        </button>
      ) : (
        <>
          <button
            className="bx-btn bx-toolbar__minimize"
            aria-label={t('toolbar.minimize')}
            title={t('toolbar.minimize')}
            onClick={() => setMinimized(true)}
            data-testid="toolbar-minimize"
          >
            <Icon name="toolbarMinimize" />
          </button>

          {tools.map((id) => {
            if (id === 'shapes') {
              const current = getTool(shapeActive ? tool : 'rectangle')!;
              return (
                <button
                  key="shapes"
                  className={`bx-btn${shapeActive ? ' is-active' : ''}`}
                  aria-label={t('toolbar.shapes')}
                  title={t('toolbar.shapes')}
                  aria-haspopup="true"
                  aria-expanded={popover === 'shapes'}
                  onClick={() => setPopover(popover === 'shapes' ? null : 'shapes')}
                  data-tool="shapes"
                >
                  <Icon name={shapeActive ? current.icon : 'shapes'} />
                </button>
              );
            }
            return toolButton(id);
          })}

          <div className="bx-toolbar__sep" role="separator" />
          {FIXED_TOOLS.filter((id) => !tools.includes(id)).map(toolButton)}
          <button
            className="bx-btn"
            aria-label={t('tool.undo')}
            title={t('tool.undo')}
            onClick={() => session.undo()}
            disabled={!pages.canUndo}
            data-tool="undo"
          >
            <Icon name="undo" />
          </button>
          <button
            className="bx-btn"
            aria-label={t('tool.redo')}
            title={t('tool.redo')}
            onClick={() => session.redo()}
            disabled={!pages.canRedo}
            data-tool="redo"
          >
            <Icon name="redo" />
          </button>
          <button
            className="bx-btn"
            aria-label={t('toolbar.more')}
            title={t('toolbar.withShortcut', { tool: t('toolbar.more'), key: '/' })}
            aria-keyshortcuts="/"
            aria-haspopup="dialog"
            aria-expanded={popover === 'more'}
            onClick={() => {
              setSearchByKeyboard(false);
              setPopover(popover === 'more' ? null : 'more');
            }}
            data-tool="more"
          >
            <Icon name="grid" />
          </button>
        </>
      )}

      {popover === 'shapes' && (
        <Popover
          toolbarY={pos.y}
          className="bx-popover--row"
          role="group"
          aria-label={t('toolbar.shapes')}
        >
          {SHAPE_TOOLS.map((id) => {
            const def = getTool(id)!;
            return (
              <button
                key={id}
                className="bx-btn"
                aria-label={t(def.label)}
                title={tip(id, t(def.label), def.label)}
                aria-keyshortcuts={shortcutFor(id)}
                aria-pressed={tool === id}
                onClick={() => run(def)}
                data-tool={id}
              >
                <Icon name={def.icon} />
              </button>
            );
          })}
        </Popover>
      )}

      {popover === 'pen' && (
        <Popover toolbarY={pos.y} role="group" aria-label={t('toolbar.penStyle')}>
          <div className="bx-popover__row">
            {penColors.map((c) => (
              <button
                key={c.color}
                className="bx-btn bx-color"
                aria-label={t(c.label)}
                title={t(c.label)}
                aria-pressed={ink.color === c.color}
                onClick={() => setInkStyle({ color: c.color })}
              >
                <span className="bx-color__dot" style={{ background: c.color }} />
              </button>
            ))}
          </div>
          <div className="bx-popover__row">
            {PEN_WIDTHS.map((w) => (
              <button
                key={w}
                className="bx-btn"
                aria-label={t(`toolbar.width.${w}` as MessageKey)}
                title={t(`toolbar.width.${w}` as MessageKey)}
                aria-pressed={ink.width === w}
                onClick={() => setInkStyle({ width: w })}
              >
                <span className="bx-width" style={{ height: w * 3 }} />
              </button>
            ))}
          </div>
        </Popover>
      )}

      {/* Not for the pen: a blank board stays clear (its colours are a tap on the pen away) */}
      {!minimized && popover === null && tool !== 'pen' && (
        <OptionsBar engine={engine} colors={penColors} toolbar={ref} />
      )}

      {popover === 'more' && (
        <MorePanel
          toolbarY={pos.y}
          focusSearch={searchByKeyboard}
          onPick={run}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}

/** Popover beside the toolbar, shifted up if needed so it stays inside the viewport. */
function Popover({
  toolbarY,
  className = '',
  children,
  ...rest
}: {
  toolbarY: number;
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const h = ref.current?.getBoundingClientRect().height ?? 0;
    const overflow = toolbarY + h + 12 - window.innerHeight;
    setTop(overflow > 0 ? -Math.min(overflow, Math.max(0, toolbarY - 12)) : 0);
  }, [toolbarY, children]);
  return (
    <div ref={ref} className={`bx-popover bx-panel ${className}`} style={{ top }} {...rest}>
      {children}
    </div>
  );
}

function MorePanel({
  toolbarY,
  focusSearch,
  onPick,
  onClose,
}: {
  toolbarY: number;
  /** Opened from the keyboard: focus the search box (not on touch, where it would pop up the
   * on-screen keyboard) */
  focusSearch: boolean;
  onPick: (d: ToolDef) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState('');
  // Names in the UI language, the second language and English all find a tool ("timer")
  const results = searchTools(query, (k) => [t(k), t2(k), en[k]].filter(Boolean).join(' '));
  const groups = Array.from(new Set(allTools().map((d) => d.group)));

  return (
    <Popover
      toolbarY={toolbarY}
      className="bx-more"
      role="dialog"
      aria-label={t('toolbar.more')}
      data-testid="more-panel"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <label className="bx-more__search">
        <Icon name="search" />
        <span className="bx-sr-only">{t('toolbar.search')}</span>
        <input
          type="search"
          value={query}
          placeholder={t('toolbar.searchPlaceholder')}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus={focusSearch}
          data-testid="tool-search"
        />
      </label>
      {results.length === 0 && <p className="bx-more__empty">{t('toolbar.noResults')}</p>}
      <div className="bx-more__groups">
        {groups.map((g) => {
          const items = results.filter((d) => d.group === g);
          if (!items.length) return null;
          return (
            <section key={g} className="bx-more__group">
              <h3>{t(`group.${g}` as MessageKey)}</h3>
              <div className="bx-more__grid">
                {items.map((d) => (
                  <button
                    key={d.id}
                    className="bx-btn bx-more__item"
                    onClick={() => onPick(d)}
                    data-more-tool={d.id}
                  >
                    <Icon name={d.icon} />
                    <span>{t(d.label)}</span>
                    {t2(d.label) && (
                      <span className="bx-more__second" lang={getSecondLanguage() ?? undefined}>
                        {t2(d.label)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </Popover>
  );
}
