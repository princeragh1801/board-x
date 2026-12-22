import type { InkStroke, SceneElement } from './types';

/**
 * What a saved page holds, read from its elements without a canvas: the pen strokes and the
 * typed text. Used to search pages that aren't on screen (other pages, recorded lessons).
 */

const live = (e: SceneElement) => e.isDeleted !== true;

/** Pen strokes, in board coordinates */
export function inkOf(elements: readonly SceneElement[]): InkStroke[] {
  return elements
    .filter((e) => live(e) && e.type === 'freedraw' && Array.isArray(e.points))
    .map((e) => {
      const x = Number(e.x) || 0;
      const y = Number(e.y) || 0;
      const points = (e.points as unknown[])
        .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2)
        .map(([px, py]) => ({ x: x + px, y: y + py }));
      return {
        id: e.id,
        points,
        color: typeof e.strokeColor === 'string' ? e.strokeColor : '#000000',
        width: Number(e.strokeWidth) || 1,
      };
    })
    .filter((s) => s.points.length > 0);
}

/** Typed text (text boxes, labels in shapes and sticky notes) */
export function textOf(elements: readonly SceneElement[]): string[] {
  return elements
    .filter((e) => live(e) && e.type === 'text')
    .map((e) => String(e.text ?? e.originalText ?? '').trim())
    .filter(Boolean);
}
