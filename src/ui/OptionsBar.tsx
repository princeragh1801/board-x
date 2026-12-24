import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type {
  ArrowEnds,
  CanvasEngine,
  FontId,
  ItemStyle,
  StrokeStyle,
  StyleProp,
  TextAlign,
} from '../canvas/types';
import {
  ARROW_ENDS,
  CORNERS,
  FONT_SIZES,
  OPACITIES,
  STROKE_STYLES,
  STROKE_WIDTHS,
  TEXT_ALIGNS,
} from '../canvas/style';
import { tp, useT, type MessageKey } from '../i18n';
import { getTool } from '../tools/registry';
import { Icon, type IconName } from './icons';
import { placeOptions } from './optionsPlacement';

export const FILL_COLORS: { color: string; label: MessageKey }[] = [
  { color: 'transparent', label: 'options.fill.none' },
  { color: '#ffc9c9', label: 'color.lightRed' },
  { color: '#ffec99', label: 'color.lightYellow' },
  { color: '#b2f2bb', label: 'color.lightGreen' },
  { color: '#a5d8ff', label: 'color.lightBlue' },
  { color: '#eebefa', label: 'color.lightPurple' },
];

/** CSS names of the canvas fonts (loaded by the canvas), for the font samples */
const FONT_CSS: Record<FontId, string> = {
  hand: 'Excalifont, Xiaolai, sans-serif',
  normal: 'Nunito, sans-serif',
  heading: '"Lilita One", sans-serif',
  code: '"Comic Shanns", monospace',
};
const FONTS: FontId[] = ['hand', 'normal', 'heading', 'code'];
const SIZE_KEYS: MessageKey[] = [
  'options.size.s',
  'options.size.m',
  'options.size.l',
  'options.size.xl',
];
const LINE_ICON: Record<StrokeStyle, IconName> = {
  solid: 'lineSolid',
  dashed: 'lineDashed',
  dotted: 'lineDotted',
};
const ALIGN_ICON: Record<TextAlign, IconName> = {
  left: 'alignLeft',
  center: 'alignCenter',
  right: 'alignRight',
};
const ARROW_ICON: Record<ArrowEnds, IconName> = {
  end: 'arrowEnd',
  both: 'arrowBoth',
  start: 'arrowStart',
  none: 'arrowNone',
};
const GROUP_LABEL: Record<StyleProp, MessageKey> = {
  strokeColor: 'options.color',
  backgroundColor: 'options.fill',
  strokeWidth: 'options.width',
  strokeStyle: 'options.lineStyle',
  fontFamily: 'options.font',
  fontSize: 'options.size',
  textAlign: 'options.align',
  bold: 'options.bold',
  italic: 'options.italic',
  underline: 'options.underline',
  strike: 'options.strike',
  highlight: 'options.highlight',
  corners: 'options.corners',
  arrowheads: 'options.arrows',
  opacity: 'options.opacity',
};

type Toggle = 'bold' | 'italic' | 'underline' | 'strike';
const TOGGLES: StyleProp[] = ['bold', 'italic', 'underline', 'strike'];
const isToggle = (p: StyleProp): p is Toggle => TOGGLES.includes(p);

interface Choice {
  key: string;
  label: string;
  pressed: boolean;
  patch: Partial<ItemStyle>;
  content: React.ReactNode;
  className?: string;
}

/**
 * The second bar: options for what is selected (floating just above it, never over it) or for
 * the tool in hand (beside the main toolbar). One compact row: each setting shows its current
 * value and opens its choices; a selection also gets duplicate, front, back and delete.
 */
export function OptionsBar({
  engine,
  colors,
  toolbar,
}: {
  engine: CanvasEngine;
  /** Ink colours to offer (they follow the board's colour) */
  colors: readonly { color: string; label: MessageKey }[];
  /** The main toolbar, to sit beside it */
  toolbar: RefObject<HTMLElement | null>;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState(() => engine.getStyleTarget());
  const [open, setOpen] = useState<StyleProp | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  // Inside the board's main landmark (with the toolbar), not loose in the page
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // (On the first render the toolbar's ref isn't set yet; its <main> is already in the page)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHost(toolbar.current?.closest('main') ?? document.querySelector('main') ?? document.body);
  }, [toolbar]);

  useEffect(
    () =>
      engine.onStyleTargetChange(() => {
        setTarget(engine.getStyleTarget());
        setOpen(null);
      }),
    [engine],
  );
  // While the selection is dragged or resized the bar steps aside
  useEffect(() => engine.onSceneChange((_, info) => setDragging(!info.settled)), [engine]);

  // Follow the selection (it moves, the board scrolls or zooms) and the toolbar
  const source = target?.source;
  useLayoutEffect(() => {
    if (!source || !host) return;
    const place = () => {
      const bar = ref.current?.getBoundingClientRect();
      if (!bar) return;
      const view = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: bar.width, height: bar.height };
      let next: { x: number; y: number; up: boolean } | null = null;
      if (source === 'selection') {
        const b = engine.getSelectionBounds();
        if (b) {
          const a = engine.sceneToClient(b.x, b.y);
          const z = engine.sceneToClient(b.x + b.width, b.y + b.height);
          const p = placeOptions(size, view, {
            selection: { left: a.x, top: a.y, right: z.x, bottom: z.y },
          });
          // Above the selection, choices open upwards so they don't cover it either
          next = { ...p, up: p.y + size.height <= a.y };
        }
      }
      const tb = toolbar.current?.getBoundingClientRect();
      if (!next) {
        // Beside the toolbar; with nothing to stand by, the top-left corner
        const anchor = tb ?? { left: 0, top: 8, right: 0, bottom: 8 };
        next = { ...placeOptions(size, view, { toolbar: anchor }), up: false };
      }
      setPos((p) =>
        next && (!p || p.x !== next.x || p.y !== next.y || p.up !== next.up) ? next : p,
      );
    };
    place();
    const timer = setInterval(place, 150);
    window.addEventListener('resize', place);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', place);
    };
  }, [engine, source, toolbar, open, host]);

  // A tap elsewhere or Escape closes an open choice
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!target || !host) return null;
  const { props, style } = target;
  const set = (patch: Partial<ItemStyle>) => {
    engine.setStyle(patch);
    setTarget(engine.getStyleTarget());
    setOpen(null);
  };
  const toolDef = getTool(engine.getTool());
  const name =
    target.source === 'selection'
      ? tp('options.selected', target.count)
      : toolDef
        ? t(toolDef.label)
        : t('options.title');

  const dot = (color: string) => <span className="bx-color__dot" style={{ background: color }} />;
  const sample = (s: React.CSSProperties) => (
    <span className="bx-options__sample" style={s}>
      {t('options.sample')}
    </span>
  );
  const choices = (p: Exclude<StyleProp, Toggle>): Choice[] => {
    switch (p) {
      case 'strokeColor':
        return colors.map((c) => ({
          key: c.color,
          label: t(c.label),
          pressed: style.strokeColor === c.color,
          patch: { strokeColor: c.color },
          content: dot(c.color),
          className: 'bx-color',
        }));
      case 'backgroundColor':
        return FILL_COLORS.map((c) => ({
          key: c.color,
          label: t(c.label),
          pressed: style.backgroundColor === c.color,
          patch: { backgroundColor: c.color },
          content: c.color === 'transparent' ? <Icon name="noFill" /> : dot(c.color),
          className: 'bx-color',
        }));
      case 'highlight':
        // The light tints, like a marker pen behind the words
        return FILL_COLORS.map((c) => ({
          key: c.color,
          label: t(c.color === 'transparent' ? 'options.highlight.none' : c.label),
          pressed: style.highlight === c.color,
          patch: { highlight: c.color },
          content:
            c.color === 'transparent' ? <Icon name="noFill" /> : sample({ background: c.color }),
        }));
      case 'strokeWidth':
        return STROKE_WIDTHS.map((w) => ({
          key: `w${w}`,
          label: t(`toolbar.width.${w}` as MessageKey),
          pressed: style.strokeWidth === w,
          patch: { strokeWidth: w },
          content: <span className="bx-width" style={{ height: w * 3 }} />,
        }));
      case 'strokeStyle':
        return STROKE_STYLES.map((s) => ({
          key: s,
          label: t(`options.line.${s}` as MessageKey),
          pressed: style.strokeStyle === s,
          patch: { strokeStyle: s },
          content: <Icon name={LINE_ICON[s]} />,
        }));
      case 'fontFamily':
        return FONTS.map((f) => ({
          key: f,
          label: t(`options.font.${f}` as MessageKey),
          pressed: style.fontFamily === f,
          patch: { fontFamily: f },
          content: sample({ fontFamily: FONT_CSS[f] }),
        }));
      case 'fontSize':
        return FONT_SIZES.map((s, i) => ({
          key: `s${s}`,
          label: t(SIZE_KEYS[i]),
          pressed: style.fontSize === s,
          patch: { fontSize: s },
          content: sample({ fontSize: 12 + i * 5 }),
        }));
      case 'textAlign':
        return TEXT_ALIGNS.map((a) => ({
          key: a,
          label: t(`options.align.${a}` as MessageKey),
          pressed: style.textAlign === a,
          patch: { textAlign: a },
          content: <Icon name={ALIGN_ICON[a]} />,
        }));
      case 'corners':
        return CORNERS.map((c) => ({
          key: c,
          label: t(`options.corners.${c}` as MessageKey),
          pressed: style.corners === c,
          patch: { corners: c },
          content: <Icon name={c === 'round' ? 'cornersRound' : 'cornersSharp'} />,
        }));
      case 'arrowheads':
        return ARROW_ENDS.map((a) => ({
          key: a,
          label: t(`options.arrows.${a}` as MessageKey),
          pressed: style.arrowheads === a,
          patch: { arrowheads: a },
          content: <Icon name={ARROW_ICON[a]} />,
        }));
      case 'opacity':
        return OPACITIES.map((n) => ({
          key: `o${n}`,
          label: t('options.opacityValue', { n }),
          pressed: style.opacity === n,
          patch: { opacity: n },
          content: (
            <span className="bx-options__opacity">
              <span className="bx-color__dot" style={{ opacity: n / 100 }} />
            </span>
          ),
        }));
    }
  };

  const action = (label: MessageKey, icon: IconName, run: () => void, danger = false) => (
    <button
      key={label}
      className={`bx-btn bx-options__action${danger ? ' is-danger' : ''}`}
      aria-label={t(label)}
      title={t(label)}
      onClick={run}
    >
      <Icon name={icon} />
    </button>
  );

  const bar = (
    <div
      ref={ref}
      className={`bx-options bx-panel${dragging ? ' is-hidden' : ''}${pos?.up ? ' opens-up' : ''}`}
      role="toolbar"
      aria-label={t('options.label', { name })}
      data-testid="options-bar"
      data-source={target.source}
      style={pos ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : { visibility: 'hidden' }}
    >
      {props.map((p) => {
        if (isToggle(p)) {
          // On or off: one tap, no list of choices
          return (
            <div key={p} className="bx-options__item">
              <button
                className="bx-btn bx-options__chip"
                aria-label={t(GROUP_LABEL[p])}
                title={t(GROUP_LABEL[p])}
                aria-pressed={style[p]}
                onClick={() => set({ [p]: !style[p] })}
                data-option={p}
              >
                <Icon name={p} />
              </button>
            </div>
          );
        }
        const list = choices(p);
        const current = list.find((c) => c.pressed) ?? list[0];
        const label = t(GROUP_LABEL[p]);
        return (
          <div key={p} className="bx-options__item">
            <button
              className={`bx-btn bx-options__chip ${current.className ?? ''}`}
              aria-label={`${label}: ${current.label}`}
              title={label}
              aria-haspopup="true"
              aria-expanded={open === p}
              onClick={() => setOpen(open === p ? null : p)}
              data-option={p}
            >
              {current.content}
            </button>
            {open === p && (
              <div className="bx-options__menu bx-panel" role="group" aria-label={label}>
                {list.map((c) => (
                  <button
                    key={c.key}
                    className={`bx-btn bx-options__choice ${c.className ?? ''}`}
                    aria-label={c.label}
                    title={c.label}
                    aria-pressed={c.pressed}
                    onClick={() => set(c.patch)}
                  >
                    {c.content}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {target.source === 'selection' && (
        <>
          {props.length > 0 && <span className="bx-options__sep" aria-hidden="true" />}
          {action('options.duplicate', 'copy', () => engine.duplicateSelection())}
          {action('options.front', 'toFront', () => engine.arrangeSelection('front'))}
          {action('options.back', 'toBack', () => engine.arrangeSelection('back'))}
          {action(
            'options.delete',
            'trash',
            () => engine.deleteElements(engine.getSelectedIds()),
            true,
          )}
        </>
      )}
    </div>
  );
  return createPortal(bar, host);
}
