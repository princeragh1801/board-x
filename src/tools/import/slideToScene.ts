import type { Rect, SceneItem } from '../../canvas/types';
import type { Deck, Slide } from './pptx';

export type Measure = (text: string, fontSize: number) => number;

/** Rough text width when no canvas is available (average glyph ≈ 0.52 em). */
export const approxMeasure: Measure = (text, fontSize) => text.length * fontSize * 0.52;

let ctx: CanvasRenderingContext2D | null | undefined;
export const canvasMeasure: Measure = (text, fontSize) => {
  if (ctx === undefined) {
    try {
      ctx = document.createElement('canvas').getContext('2d');
    } catch {
      ctx = null;
    }
  }
  if (!ctx) return approxMeasure(text, fontSize);
  ctx.font = `${fontSize}px Nunito, system-ui, sans-serif`;
  return ctx.measureText(text).width;
};

/** Word-wrap one paragraph to `maxWidth`. Existing line breaks are kept. */
export function wrapLines(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: Measure,
): string[] {
  const out: string[] = [];
  for (const hard of text.split('\n')) {
    const words = hard.split(/(\s+)/).filter((w) => w !== '');
    let line = '';
    for (const w of words) {
      const next = line + w;
      if (line.trim() && measure(next.trimEnd(), fontSize) > maxWidth) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else {
        line = next;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

const LINE_HEIGHT = 1.25;
const MIN_FONT = 10;

/**
 * Lay out one slide inside `target` (scene coordinates): a locked outline of the slide, its
 * pictures, and its text as editable text elements (one per paragraph, wrapped to the box).
 */
export function slideToItems(
  slide: Slide,
  deck: Deck,
  target: Rect,
  measure: Measure = canvasMeasure,
): SceneItem[] {
  const s = target.width / deck.width;
  const X = (x: number) => target.x + x * s;
  const Y = (y: number) => target.y + y * s;
  const items: SceneItem[] = [
    {
      kind: 'rect',
      rect: target,
      strokeColor: '#ced4da',
      backgroundColor: slide.background ?? 'transparent',
      locked: true,
    },
  ];
  for (const item of slide.items) {
    if (item.kind === 'image') {
      items.push({
        kind: 'image',
        dataUrl: item.dataUrl,
        mimeType: item.mimeType,
        rect: {
          x: X(item.box.x),
          y: Y(item.box.y),
          width: item.box.width * s,
          height: item.box.height * s,
        },
      });
      continue;
    }
    const boxWidth = item.box.width * s;
    const laid = item.paragraphs
      .filter((p) => p.text.trim())
      .map((p) => {
        const fontSize = Math.max(MIN_FONT, p.fontSize * s);
        const text = (p.bullet ? '• ' : '') + p.text;
        const lines = wrapLines(text, boxWidth * 0.96, fontSize, measure);
        return {
          p,
          fontSize,
          text: lines.join('\n'),
          height: lines.length * fontSize * LINE_HEIGHT,
        };
      });
    const gap = (fs: number) => fs * 0.35;
    const total = laid.reduce((h, l, i) => h + l.height + (i ? gap(l.fontSize) : 0), 0);
    const boxTop = Y(item.box.y);
    const boxHeight = item.box.height * s;
    let y =
      item.anchor === 'middle'
        ? boxTop + (boxHeight - total) / 2
        : item.anchor === 'bottom'
          ? boxTop + boxHeight - total
          : boxTop;
    laid.forEach((l, i) => {
      if (i) y += gap(l.fontSize);
      items.push({
        kind: 'text',
        text: l.text,
        x: X(item.box.x),
        y,
        fontSize: l.fontSize,
        color: l.p.color,
        align: l.p.align,
        boxWidth,
        font: 'sans',
      });
      y += l.height;
    });
  }
  return items;
}
