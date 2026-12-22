import type { CanvasEngine, Rect } from '../canvas/types';

/** A screen rectangle in client pixels */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

/**
 * The largest part of `screen` that no floating control covers. Each control that overlaps
 * cuts away the side that loses the least room (a toolbar on the left cuts the left strip,
 * the page bar at the bottom cuts the bottom strip), with `gap` pixels of breathing room.
 */
export function largestFreeBox(screen: Box, blockers: readonly Box[], gap = 16): Box {
  let free = { ...screen };
  for (const b of blockers) {
    const overlaps =
      b.left < free.right && b.right > free.left && b.top < free.bottom && b.bottom > free.top;
    if (!overlaps) continue;
    const options: Box[] = [
      { ...free, right: Math.min(free.right, b.left - gap) },
      { ...free, left: Math.max(free.left, b.right + gap) },
      { ...free, bottom: Math.min(free.bottom, b.top - gap) },
      { ...free, top: Math.max(free.top, b.bottom + gap) },
    ];
    free = options.reduce((best, o) => (area(o) > area(best) ? o : best));
  }
  return free;
}

const FLOATING = ['[data-testid="toolbar"]', '[data-testid="page-bar"]'];

/**
 * The visible board area (scene coordinates) that the toolbar and page bar don't cover: where
 * new content should go so the presenter can see it straight away.
 */
export function freeArea(engine: CanvasEngine): Rect {
  const view = engine.getViewportRect();
  if (typeof document === 'undefined') return view;
  const a = engine.sceneToClient(view.x, view.y);
  const b = engine.sceneToClient(view.x + view.width, view.y + view.height);
  const blockers = FLOATING.flatMap((sel) =>
    Array.from(document.querySelectorAll(sel), (el) => el.getBoundingClientRect()),
  ).filter((r) => r.width > 0 && r.height > 0);
  const free = largestFreeBox({ left: a.x, top: a.y, right: b.x, bottom: b.y }, blockers);
  // Never shrink to nothing on a tiny screen: fall back to the whole view
  if (area(free) < area({ left: a.x, top: a.y, right: b.x, bottom: b.y }) * 0.3) return view;
  const p = engine.clientToScene(free.left, free.top);
  const q = engine.clientToScene(free.right, free.bottom);
  return { x: p.x, y: p.y, width: q.x - p.x, height: q.y - p.y };
}
