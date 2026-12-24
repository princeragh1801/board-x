/**
 * Which style settings fit which objects, and how a style change maps onto an object. Plain data
 * (engine element fields), no engine import, so it is tested on its own.
 */
import type { FontId, ItemStyle, StrokeStyle, StyleProp, TextAlign, ToolId } from './types';

/** Excalidraw font codes (FONT_FAMILY) for our four fonts */
export const FONT_CODES: Record<FontId, number> = { hand: 5, normal: 6, heading: 7, code: 8 };
export const FONT_IDS: readonly FontId[] = ['hand', 'normal', 'heading', 'code'];
/** Older boards use the legacy fonts: show them as their nearest match */
const LEGACY_FONTS: Record<number, FontId> = { 1: 'hand', 2: 'normal', 3: 'code', 9: 'normal' };

/** Big enough to read from the back of a classroom */
export const FONT_SIZES = [20, 28, 36, 56] as const;
export const STROKE_WIDTHS: readonly ItemStyle['strokeWidth'][] = [1, 2, 4];
export const STROKE_STYLES: readonly StrokeStyle[] = ['solid', 'dashed', 'dotted'];
export const TEXT_ALIGNS: readonly TextAlign[] = ['left', 'center', 'right'];

export const DEFAULT_STYLE: ItemStyle = {
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  strokeWidth: 2,
  strokeStyle: 'solid',
  fontFamily: 'hand',
  fontSize: 20,
  textAlign: 'left',
};

const TEXT_PROPS: StyleProp[] = ['strokeColor', 'fontFamily', 'fontSize', 'textAlign'];
const SHAPE_PROPS: StyleProp[] = ['strokeColor', 'backgroundColor', 'strokeWidth', 'strokeStyle'];
const LINE_PROPS: StyleProp[] = ['strokeColor', 'strokeWidth', 'strokeStyle'];
const INK_PROPS: StyleProp[] = ['strokeColor', 'strokeWidth'];
const ORDER: StyleProp[] = [
  'strokeColor',
  'backgroundColor',
  'strokeWidth',
  'strokeStyle',
  'fontFamily',
  'fontSize',
  'textAlign',
];

/** Settings for an object of this engine type (a shape with a label also gets the text ones) */
export function propsForType(type: string, hasLabel = false): StyleProp[] {
  const own =
    type === 'text'
      ? TEXT_PROPS
      : type === 'rectangle' || type === 'ellipse' || type === 'diamond'
        ? SHAPE_PROPS
        : type === 'arrow' || type === 'line'
          ? LINE_PROPS
          : type === 'freedraw'
            ? INK_PROPS
            : [];
  return hasLabel ? mergeProps([own, TEXT_PROPS]) : own;
}

/** Settings for the next object drawn with this tool (none for the eraser, hand, laser, select) */
export function propsForTool(tool: ToolId): StyleProp[] {
  if (tool === 'pen') return INK_PROPS;
  if (tool === 'text') return TEXT_PROPS;
  if (tool === 'rectangle' || tool === 'ellipse' || tool === 'diamond') return SHAPE_PROPS;
  if (tool === 'arrow' || tool === 'line') return LINE_PROPS;
  return [];
}

/** Every setting that fits any of these objects, in display order */
export function mergeProps(lists: readonly (readonly StyleProp[])[]): StyleProp[] {
  const all = new Set(lists.flat());
  return ORDER.filter((p) => all.has(p));
}

const nearest = <T extends number>(list: readonly T[], v: number): T =>
  list.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), list[0]);

/** An object's style as the options bar shows it (unknown fields fall back to `base`) */
export function readStyle(el: Record<string, unknown>, base: ItemStyle = DEFAULT_STYLE): ItemStyle {
  const font = typeof el.fontFamily === 'number' ? el.fontFamily : undefined;
  const fontId =
    font === undefined
      ? base.fontFamily
      : (FONT_IDS.find((f) => FONT_CODES[f] === font) ?? LEGACY_FONTS[font] ?? base.fontFamily);
  return {
    strokeColor: typeof el.strokeColor === 'string' ? el.strokeColor : base.strokeColor,
    backgroundColor:
      typeof el.backgroundColor === 'string' ? el.backgroundColor : base.backgroundColor,
    strokeWidth:
      typeof el.strokeWidth === 'number'
        ? nearest(STROKE_WIDTHS, el.strokeWidth)
        : base.strokeWidth,
    strokeStyle: STROKE_STYLES.includes(el.strokeStyle as StrokeStyle)
      ? (el.strokeStyle as StrokeStyle)
      : base.strokeStyle,
    fontFamily: fontId,
    fontSize: typeof el.fontSize === 'number' ? el.fontSize : base.fontSize,
    textAlign: TEXT_ALIGNS.includes(el.textAlign as TextAlign)
      ? (el.textAlign as TextAlign)
      : base.textAlign,
  };
}

/**
 * The element fields to change for this style patch: only the settings this kind of object has.
 * Returns null when nothing changes.
 */
export function fieldsFor(
  type: string,
  patch: Partial<ItemStyle>,
): Record<string, string | number> | null {
  const fits = new Set(propsForType(type));
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(patch) as [StyleProp, ItemStyle[StyleProp]][]) {
    if (!fits.has(key) || value === undefined) continue;
    if (key === 'fontFamily') out.fontFamily = FONT_CODES[value as FontId];
    else out[key] = value;
    // A fill is drawn solid (not the hand-drawn hatching), so it reads well on a panel
    if (key === 'backgroundColor' && value !== 'transparent') out.fillStyle = 'solid';
  }
  return Object.keys(out).length ? out : null;
}
