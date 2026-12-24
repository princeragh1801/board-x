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
  STROKE_STYLES,
  STROKE_WIDTHS,
  TEXT_ALIGNS,
} from '../canvas/style';
import { tp, useT, type MessageKey } from '../i18n';
import { getTool } from '../tools/registry';
import { Icon, type IconName } from './icons';
import { placePanel } from './optionsPlacement';
import { loadToolbarPrefs, saveToolbarPrefs } from './toolbarPrefs';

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
const TOGGLES: Toggle[] = ['bold', 'italic', 'underline', 'strike'];
const isToggle = (p: StyleProp): p is Toggle => (TOGGLES as StyleProp[]).includes(p);
/** Narrower than this (a phone), the panel starts folded */
const NARROW = 600;

interface Choice {
  key: string;
  label: string;
  pressed: boolean;
  patch: Partial<ItemStyle>;
  content: React.ReactNode;
  className?: string;
}

/**
 * The settings panel: what is selected, or the tool in hand (the next object). On the left edge
 * under the main toolbar, like a drawing app's properties panel: one headed section per setting
 * with every choice in view (no menus to open), opacity as a slider, and for a selection the
 * layer actions (duplicate, front, back, delete). It folds to its title, remembered.
 */
export function OptionsPanel({
  engine,
  colors,
  toolbar,
}: {
  engine: CanvasEngine;
  /** Ink colours to offer (they follow the board's colour) */
  colors: readonly { color: string; label: MessageKey }[];
  /** The main toolbar, to sit under it */
  toolbar: RefObject<HTMLElement | null>;
}) {
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  const [target, setTarget] = useState(() => engine.getStyleTarget());
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsedState] = useState(
    () => loadToolbarPrefs().optionsCollapsed ?? window.innerWidth < NARROW,
  );
  const setCollapsed = (on: boolean) => {
    setCollapsedState(on);
    saveToolbarPrefs({ optionsCollapsed: on });
  };
  const [place, setPlace] = useState<ReturnType<typeof placePanel> | null>(null);
  // Inside the board's main landmark (with the toolbar), not loose in the page
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // (On the first render the toolbar's ref isn't set yet; its <main> is already in the page)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHost(toolbar.current?.closest('main') ?? document.querySelector('main') ?? document.body);
  }, [toolbar]);

  useEffect(() => engine.onStyleTargetChange(() => setTarget(engine.getStyleTarget())), [engine]);
  // While the selection is dragged or resized the panel steps aside
  useEffect(() => engine.onSceneChange((_, info) => setDragging(!info.settled)), [engine]);

  // Under the toolbar, wherever it was put (it can be dragged, minimized, or follow the hand)
  const shown = !!target;
  useLayoutEffect(() => {
    if (!shown || !host) return;
    const update = () => {
      const r = toolbar.current?.getBoundingClientRect();
      const tb = r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
      const next = placePanel({ width: window.innerWidth, height: window.innerHeight }, tb);
      setPlace((p) =>
        p &&
        p.left === next.left &&
        p.top === next.top &&
        p.bottom === next.bottom &&
        p.maxHeight === next.maxHeight
          ? p
          : next,
      );
    };
    update();
    const timer = setInterval(update, 200);
    window.addEventListener('resize', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', update);
    };
  }, [shown, host, toolbar]);

  if (!target || !host) return null;
  const { props, style } = target;
  const set = (patch: Partial<ItemStyle>) => {
    engine.setStyle(patch);
    setTarget(engine.getStyleTarget());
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
  const choices = (p: Exclude<StyleProp, Toggle | 'opacity'>): Choice[] => {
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
    }
  };

  /** One headed section; its buttons are a group named by the heading */
  const section = (key: string, label: string, children: React.ReactNode) => (
    <div key={key} className="bx-options__section" role="group" aria-label={label}>
      <h3 className="bx-options__heading" aria-hidden="true">
        {label}
      </h3>
      <div className="bx-options__row">{children}</div>
    </div>
  );
  const action = (label: MessageKey, icon: IconName, run: () => void, danger = false) => (
    <button
      key={label}
      className={`bx-btn bx-options__choice${danger ? ' is-danger' : ''}`}
      aria-label={t(label)}
      title={t(label)}
      onClick={run}
    >
      <Icon name={icon} />
    </button>
  );

  const toggles = TOGGLES.filter((p) => props.includes(p));
  const sections = props.flatMap((p) => {
    if (isToggle(p)) {
      // Bold, italic, underline and strikethrough share one row, where the first of them is
      if (p !== toggles[0]) return [];
      return [
        section(
          'textStyle',
          t('options.textStyle'),
          toggles.map((k) => (
            <button
              key={k}
              className="bx-btn bx-options__choice"
              aria-label={t(GROUP_LABEL[k])}
              title={t(GROUP_LABEL[k])}
              aria-pressed={style[k]}
              onClick={() => set({ [k]: !style[k] })}
              data-option={k}
            >
              <Icon name={k} />
            </button>
          )),
        ),
      ];
    }
    if (p === 'opacity') {
      return [
        section(
          p,
          t(GROUP_LABEL[p]),
          <OpacitySlider
            label={t(GROUP_LABEL[p])}
            value={style.opacity}
            onCommit={(opacity) => set({ opacity })}
          />,
        ),
      ];
    }
    return [
      section(
        p,
        t(GROUP_LABEL[p]),
        choices(p).map((c) => (
          <button
            key={c.key}
            className={`bx-btn bx-options__choice ${c.className ?? ''}`}
            aria-label={c.label}
            title={c.label}
            aria-pressed={c.pressed}
            onClick={() => set(c.patch)}
            data-option={p}
          >
            {c.content}
          </button>
        )),
      ),
    ];
  });

  const panel = (
    <section
      ref={ref}
      className={`bx-options bx-panel${dragging ? ' is-hidden' : ''}${collapsed ? ' is-collapsed' : ''}`}
      aria-label={t('options.label', { name })}
      data-testid="options-panel"
      data-source={target.source}
      style={
        place
          ? {
              left: place.left,
              top: place.top ?? undefined,
              bottom: place.bottom ?? undefined,
              maxHeight: place.maxHeight,
            }
          : { visibility: 'hidden' }
      }
    >
      <div className="bx-options__title">
        <span className="bx-options__name">{name}</span>
        <button
          className="bx-btn bx-options__fold"
          aria-label={t(collapsed ? 'options.expand' : 'options.collapse')}
          title={t(collapsed ? 'options.expand' : 'options.collapse')}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
          data-testid="options-fold"
        >
          <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} />
        </button>
      </div>
      {!collapsed && (
        <div className="bx-options__body">
          {sections}
          {target.source === 'selection' &&
            section('arrange', t('options.arrange'), [
              action('options.duplicate', 'copy', () => engine.duplicateSelection()),
              action('options.front', 'toFront', () => engine.arrangeSelection('front')),
              action('options.back', 'toBack', () => engine.arrangeSelection('back')),
              action(
                'options.delete',
                'trash',
                () => engine.deleteElements(engine.getSelectedIds()),
                true,
              ),
            ])}
        </div>
      )}
    </section>
  );
  return createPortal(panel, host);
}

/**
 * Opacity from 10 to 100 %. It shows the value while it is dragged and changes the object once,
 * when let go (or per arrow key), so a drag is one Undo step.
 */
function OpacitySlider({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  // The native change event fires once, when the slider is let go (React's onChange fires on
  // every move)
  const commit = useRef(onCommit);
  useLayoutEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    const onChange = () => {
      setDraft(null);
      commit.current(Number(input.value));
    };
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, []);
  return (
    <div className="bx-options__slider">
      <input
        ref={ref}
        type="range"
        min={10}
        max={100}
        step={5}
        value={shown}
        aria-label={label}
        aria-valuetext={t('options.opacityValue', { n: shown })}
        onChange={(e) => setDraft(Number(e.target.value))}
        data-testid="opacity-slider"
      />
      <output className="bx-options__value">{t('options.opacityValue', { n: shown })}</output>
    </div>
  );
}
