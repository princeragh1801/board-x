import type { Rect, SceneItem } from '../../canvas/types';
import { sampleCurve, tickStep, type Expr } from './expression';

export interface GraphRange {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface GraphLine {
  label: string;
  f: Expr;
  color: string;
}

export const DEFAULT_RANGE: GraphRange = { x0: -10, x1: 10, y0: -10, y1: 10 };
/** Curve colours: distinct for colour-blind viewers (blue, orange, green) */
export const LINE_COLORS = ['#1864ab', '#d9480f', '#2b8a3e'] as const;
const GRID = '#dee2e6';
const AXIS = '#495057';

export function validRange(r: GraphRange): boolean {
  return [r.x0, r.x1, r.y0, r.y1].every(Number.isFinite) && r.x1 > r.x0 && r.y1 > r.y0;
}

/** Tick values across [a, b] (including 0 when in range), at round steps. */
export function ticks(a: number, b: number): number[] {
  const step = tickStep(b - a);
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  }
  return out;
}

type P = { x: number; y: number };

/** Cut a polyline to y0 ≤ y ≤ y1, ending each piece exactly where it crosses the edge. */
export function clipY(points: readonly P[], y0: number, y1: number): P[][] {
  const out: P[][] = [];
  let cur: P[] = [];
  const inside = (p: P) => p.y >= y0 && p.y <= y1;
  const cross = (a: P, b: P, y: number): P => ({
    x: a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x),
    y,
  });
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (inside(p)) {
      if (prev && !inside(prev)) cur.push(cross(prev, p, prev.y < y0 ? y0 : y1));
      cur.push(p);
    } else if (prev && inside(prev)) {
      cur.push(cross(prev, p, p.y < y0 ? y0 : y1));
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  });
  if (cur.length > 1) out.push(cur);
  return out;
}

function fmt(v: number): string {
  return String(Number(v.toPrecision(6)));
}

/**
 * A graph as board items (all in one group): grid, axes with numbers, the curves and their
 * labels. Everything is normal ink and text, so it can be moved, written on or erased.
 */
export function graphItems(
  lines: readonly GraphLine[],
  range: GraphRange,
  rect: Rect,
  group: string,
): SceneItem[] {
  const { x0, x1, y0, y1 } = range;
  const sx = (x: number) => rect.x + ((x - x0) / (x1 - x0)) * rect.width;
  const sy = (y: number) => rect.y + ((y1 - y) / (y1 - y0)) * rect.height;
  const items: SceneItem[] = [];
  const ink = (points: { x: number; y: number }[], color: string, width: 1 | 2 | 4) =>
    items.push({ kind: 'ink', points, color, width, group });
  const fontSize = Math.max(12, Math.round(rect.height / 28));

  const xt = ticks(x0, x1);
  const yt = ticks(y0, y1);
  for (const x of xt)
    ink(
      [
        { x: sx(x), y: rect.y },
        { x: sx(x), y: rect.y + rect.height },
      ],
      GRID,
      1,
    );
  for (const y of yt)
    ink(
      [
        { x: rect.x, y: sy(y) },
        { x: rect.x + rect.width, y: sy(y) },
      ],
      GRID,
      1,
    );

  // Axes sit at 0 when 0 is in range, else along the nearest edge
  const ax = Math.min(Math.max(0, x0), x1);
  const ay = Math.min(Math.max(0, y0), y1);
  ink(
    [
      { x: rect.x, y: sy(ay) },
      { x: rect.x + rect.width, y: sy(ay) },
    ],
    AXIS,
    2,
  );
  ink(
    [
      { x: sx(ax), y: rect.y },
      { x: sx(ax), y: rect.y + rect.height },
    ],
    AXIS,
    2,
  );
  // Numbers: every other tick when crowded
  const every = (n: number) => (n > 12 ? 2 : 1);
  xt.forEach((x, i) => {
    if (x === ax || i % every(xt.length)) return;
    items.push({
      kind: 'text',
      text: fmt(x),
      x: sx(x) - fontSize,
      y: sy(ay) + 4,
      fontSize,
      color: AXIS,
      align: 'center',
      boxWidth: fontSize * 2,
      font: 'sans',
      group,
    });
  });
  yt.forEach((y, i) => {
    if (y === ay || i % every(yt.length)) return;
    items.push({
      kind: 'text',
      text: fmt(y),
      x: sx(ax) + 6,
      y: sy(y) - fontSize * 0.6,
      fontSize,
      color: AXIS,
      font: 'sans',
      group,
    });
  });

  lines.forEach((line, i) => {
    for (const part of sampleCurve(line.f, range, Math.round(rect.width))) {
      ink(
        part.map((p) => ({ x: sx(p.x), y: sy(Math.max(y0, Math.min(y1, p.y))) })),
        line.color,
        2,
      );
    }
    items.push({
      kind: 'text',
      text: line.label,
      x: rect.x + 8,
      y: rect.y + 8 + i * fontSize * 1.5,
      fontSize: Math.round(fontSize * 1.2),
      color: line.color,
      font: 'sans',
      group,
    });
  });
  return items;
}
