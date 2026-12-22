import type { Rect } from '../../canvas/types';

/** Team zones: the board split into 2–4 areas, each with its own pen, eraser, undo and score. */

export type ZoneCount = 2 | 3 | 4;
export const ZONE_COUNTS: readonly ZoneCount[] = [2, 3, 4];
export const MAX_ZONES = 4;

/** Team colours: distinct for colour-blind viewers too (blue, orange, green, magenta). */
export const TEAM_COLORS = ['#1864ab', '#d9480f', '#2b8a3e', '#a61e4d'] as const;
export const BLACK_INK = '#1b1f24';
/** Line width of each pen size on screen, in CSS px (a board pen of the same size is close). */
export const PEN_PX = { 1: 2.5, 2: 4, 4: 8 } as const;
/** Eraser radius in CSS px */
export const ERASER_RADIUS = 18;

/**
 * Stroke points are stored in zone units: 1000 units = the zone's shorter side. Ink then scales
 * with its zone when the number of teams (or the window) changes, and never ends up out of view.
 */
export const ZONE_UNITS = 1000;

/** Screen px per zone unit for a zone of this size (1 if it has no size yet). */
export function pxPerUnit(width: number, height: number): number {
  const side = Math.min(width, height);
  return side > 0 ? side / ZONE_UNITS : 1;
}

export interface Point {
  x: number;
  y: number;
}

export interface Stroke {
  id: string;
  color: string;
  width: 1 | 2 | 4;
  /** Zone units (see ZONE_UNITS) from the zone's top-left corner */
  points: Point[];
}

type Action =
  | { type: 'add'; id: string }
  | { type: 'erase'; group: string; removed: { stroke: Stroke; at: number }[] }
  | { type: 'clear'; strokes: Stroke[] };

export interface ZoneInk {
  strokes: Stroke[];
  history: Action[];
}

export const EMPTY_ZONE: ZoneInk = { strokes: [], history: [] };

/**
 * Where each zone sits, in px of the area. Two or three zones are side by side on a landscape
 * screen and stacked on a portrait one; four make a 2 × 2 grid.
 */
export function zoneRects(count: ZoneCount, width: number, height: number): Rect[] {
  if (count === 4) {
    const w = width / 2;
    const h = height / 2;
    return [0, 1, 2, 3].map((i) => ({
      x: (i % 2) * w,
      y: Math.floor(i / 2) * h,
      width: w,
      height: h,
    }));
  }
  const landscape = width >= height;
  return Array.from({ length: count }, (_, i) =>
    landscape
      ? { x: (i * width) / count, y: 0, width: width / count, height }
      : { x: 0, y: (i * height) / count, width, height: height / count },
  );
}

/** Fewest zones that still show every zone with ink in it (fewer would hide a team's work). */
export function minZoneCount(inks: readonly ZoneInk[]): ZoneCount {
  let last = -1;
  inks.forEach((z, i) => z.strokes.length && (last = i));
  return Math.max(2, last + 1) as ZoneCount;
}

export function addStroke(z: ZoneInk, stroke: Stroke): ZoneInk {
  if (!stroke.points.length) return z;
  return {
    strokes: [...z.strokes, stroke],
    history: [...z.history, { type: 'add', id: stroke.id }],
  };
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Does a circle at p with radius r touch the stroke? */
export function strokeHit(stroke: Stroke, p: Point, r: number): boolean {
  const reach = r + PEN_PX[stroke.width] / 2;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= reach;
  for (let i = 1; i < pts.length; i++)
    if (distToSegment(p, pts[i - 1], pts[i]) <= reach) return true;
  return false;
}

/**
 * Erase the strokes touched at p. Erasing within one sweep (same `group`) is one undo step.
 */
export function eraseAt(z: ZoneInk, p: Point, r: number, group: string): ZoneInk {
  const removed = z.strokes.flatMap((stroke, at) =>
    strokeHit(stroke, p, r) ? [{ stroke, at }] : [],
  );
  if (!removed.length) return z;
  const gone = new Set(removed.map((x) => x.stroke.id));
  const strokes = z.strokes.filter((s) => !gone.has(s.id));
  const last = z.history[z.history.length - 1];
  const history =
    last?.type === 'erase' && last.group === group
      ? [...z.history.slice(0, -1), { ...last, removed: [...last.removed, ...removed] }]
      : [...z.history, { type: 'erase' as const, group, removed }];
  return { strokes, history };
}

export function clearZone(z: ZoneInk): ZoneInk {
  if (!z.strokes.length) return z;
  return { strokes: [], history: [...z.history, { type: 'clear', strokes: z.strokes }] };
}

export function canUndo(z: ZoneInk): boolean {
  return z.history.length > 0;
}

export function undo(z: ZoneInk): ZoneInk {
  const last = z.history[z.history.length - 1];
  if (!last) return z;
  const history = z.history.slice(0, -1);
  if (last.type === 'add') return { strokes: z.strokes.filter((s) => s.id !== last.id), history };
  if (last.type === 'clear') return { strokes: last.strokes, history };
  // Put erased strokes back in their places (in the order they were erased, reversed)
  const strokes = [...z.strokes];
  for (const { stroke, at } of [...last.removed].reverse()) strokes.splice(at, 0, stroke);
  return { strokes, history };
}

/** Drop points closer than `min` px to the previous one (keeps strokes light). */
export function simplify(points: readonly Point[], min = 1.5): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= min) out.push(p);
  }
  const last = points[points.length - 1];
  if (last && out[out.length - 1] !== last && out.length > 1) out[out.length - 1] = last;
  return out;
}

let strokeCounter = 0;
export function newStrokeId(): string {
  strokeCounter += 1;
  return `z${Date.now().toString(36)}${strokeCounter.toString(36)}`;
}
