import type { SceneItem } from '../../canvas/types';

/**
 * On-device shape recognition (T32): a rough pen stroke becomes a clean line, arrow, circle,
 * ellipse, triangle, rectangle or diamond. Pure geometry, no model and no network, so it is
 * instant and works offline. Anything it isn't sure about stays as ink.
 */

export type ShapeKind =
  'line' | 'arrow' | 'circle' | 'ellipse' | 'triangle' | 'rectangle' | 'diamond';

export interface RecognizedShape {
  kind: ShapeKind;
  item: SceneItem;
}

interface P {
  x: number;
  y: number;
}

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

function pathLength(pts: readonly P[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += dist(pts[i - 1], pts[i]);
  return n;
}

/** Distance from p to the segment a–b. */
function segDist(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer–Douglas–Peucker: the corners of a polyline, within `eps`. */
export function simplify(pts: readonly P[], eps: number): P[] {
  if (pts.length < 3) return [...pts];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], pts[0], pts[pts.length - 1]);
    if (d > worst) {
      worst = d;
      at = i;
    }
  }
  if (worst <= eps) return [pts[0], pts[pts.length - 1]];
  const left = simplify(pts.slice(0, at + 1), eps);
  return [...left.slice(0, -1), ...simplify(pts.slice(at), eps)];
}

/** Interior angle at b (degrees) between b→a and b→c. */
function angleAt(a: P, b: P, c: P): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** The corners of a closed stroke, with near-straight "corners" merged away. */
function corners(pts: readonly P[], eps: number): P[] {
  // Start the closed loop at the point farthest from the first one, so the start isn't a corner
  // by accident
  let far = 0;
  pts.forEach((p, i) => dist(p, pts[0]) > dist(pts[far], pts[0]) && (far = i));
  const loop = [...pts.slice(far), ...pts.slice(1, far + 1)];
  let poly = simplify(loop, eps).slice(0, -1);
  let changed = true;
  while (changed && poly.length > 3) {
    changed = false;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[(i - 1 + poly.length) % poly.length];
      const c = poly[(i + 1) % poly.length];
      if (angleAt(a, poly[i], c) > 155) {
        poly = poly.filter((_, j) => j !== i);
        changed = true;
        break;
      }
    }
  }
  return poly;
}

/** Mean distance from the stroke to a closed polygon, as a share of the size. */
function polygonError(pts: readonly P[], poly: readonly P[], size: number): number {
  let sum = 0;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++)
      best = Math.min(best, segDist(p, poly[i], poly[(i + 1) % poly.length]));
    sum += best;
  }
  return sum / pts.length / size;
}

/** Mean distance from the stroke to the ellipse inside its bounding box, as a share of the size. */
function ellipseError(pts: readonly P[], box: Box, size: number): number {
  const a = box.w / 2;
  const b = box.h / 2;
  const cx = box.x + a;
  const cy = box.y + b;
  let sum = 0;
  for (const p of pts) {
    const r = Math.hypot((p.x - cx) / a, (p.y - cy) / b);
    sum += Math.abs(r - 1) * ((a + b) / 2);
  }
  return sum / pts.length / size;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function bounds(pts: readonly P[]): Box {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Snap a line to horizontal or vertical when it is within 6° of it. */
function snapLine(a: P, b: P): [P, P] {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const off = (d: number) => Math.abs(((deg - d + 540) % 360) - 180);
  if (off(0) < 6 || off(180) < 6) return [a, { x: b.x, y: a.y }];
  if (off(90) < 6 || off(-90) < 6) return [a, { x: a.x, y: b.y }];
  return [a, b];
}

/** A single-stroke arrow: shaft to the tip, one barb, back to the tip, the other barb. */
function arrowFrom(pts: readonly P[], diag: number): [P, P] | null {
  const v = simplify(pts, diag * 0.06);
  if (v.length !== 5) return null;
  const [start, tip, a, tip2, b] = v;
  const shaft = dist(start, tip);
  if (dist(tip, tip2) > shaft * 0.2) return null;
  const barbs = [dist(tip, a), dist(tip2, b)];
  if (barbs.some((l) => l < shaft * 0.08 || l > shaft * 0.6)) return null;
  // Both barbs point back along the shaft, one on each side of it
  const dir = { x: (tip.x - start.x) / shaft, y: (tip.y - start.y) / shaft };
  const back = (p: P, from: P) => (p.x - from.x) * dir.x + (p.y - from.y) * dir.y < 0;
  const side = (p: P) => Math.sign((p.x - start.x) * dir.y - (p.y - start.y) * dir.x);
  if (!back(a, tip) || !back(b, tip2) || side(a) === side(b)) return null;
  return [start, { x: (tip.x + tip2.x) / 2, y: (tip.y + tip2.y) / 2 }];
}

/**
 * The clean shape a stroke was meant to be, or null to keep the ink. `width` is the outline
 * thickness for the shape.
 */
export function recognizeShape(
  raw: readonly P[],
  color: string,
  width: number,
): RecognizedShape | null {
  const pts = raw.filter((p, i) => i === 0 || dist(p, raw[i - 1]) > 0.5);
  if (pts.length < 5) return null;
  const box = bounds(pts);
  const diag = Math.hypot(box.w, box.h);
  if (diag < 40) return null;
  const len = pathLength(pts);
  const first = pts[0];
  const last = pts[pts.length - 1];

  // Open strokes: a straight line, or an arrow
  if (dist(first, last) > diag * 0.25) {
    if (dist(first, last) / len >= 0.95) {
      return { kind: 'line', item: { kind: 'line', points: snapLine(first, last), color, width } };
    }
    const arrow = arrowFrom(pts, diag);
    if (arrow) {
      const points = snapLine(arrow[0], arrow[1]);
      return { kind: 'arrow', item: { kind: 'line', points, color, width, arrow: true } };
    }
    return null;
  }

  // Closed strokes: compare how well an ellipse and a polygon fit
  if (box.w < 20 || box.h < 20) return null;
  const eErr = ellipseError(pts, box, diag);
  const poly = corners(pts, diag * 0.05);
  const pErr = poly.length === 3 || poly.length === 4 ? polygonError(pts, poly, diag) : Infinity;

  if (eErr < 0.035 && eErr <= pErr) {
    const round = Math.abs(box.w - box.h) / Math.max(box.w, box.h) < 0.2;
    if (round) {
      const s = (box.w + box.h) / 2;
      const rect = {
        x: box.x + box.w / 2 - s / 2,
        y: box.y + box.h / 2 - s / 2,
        width: s,
        height: s,
      };
      return { kind: 'circle', item: { kind: 'ellipse', rect, color, outline: width } };
    }
    const rect = { x: box.x, y: box.y, width: box.w, height: box.h };
    return { kind: 'ellipse', item: { kind: 'ellipse', rect, color, outline: width } };
  }
  if (pErr > 0.035) return null;

  if (poly.length === 3) {
    return { kind: 'triangle', item: { kind: 'line', points: poly, color, width, closed: true } };
  }
  const angles = poly.map((p, i) => angleAt(poly[(i - 1 + 4) % 4], p, poly[(i + 1) % 4]));
  const mids = [
    { x: box.x + box.w / 2, y: box.y },
    { x: box.x + box.w, y: box.y + box.h / 2 },
    { x: box.x + box.w / 2, y: box.y + box.h },
    { x: box.x, y: box.y + box.h / 2 },
  ];
  // A diamond has its corners at the middles of its bounding box's sides
  if (poly.every((p) => mids.some((m) => dist(p, m) < diag * 0.15))) {
    return { kind: 'diamond', item: { kind: 'line', points: mids, color, width, closed: true } };
  }
  if (angles.every((a) => Math.abs(a - 90) < 20)) {
    // Drawn level (every side within 12° of horizontal or vertical): an upright rectangle
    const level = poly.every((p, i) => {
      const q = poly[(i + 1) % 4];
      const deg = Math.abs((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI) % 90;
      return deg < 12 || deg > 78;
    });
    if (level) {
      const rect = { x: box.x, y: box.y, width: box.w, height: box.h };
      return {
        kind: 'rectangle',
        item: {
          kind: 'rect',
          rect,
          strokeColor: color,
          backgroundColor: 'transparent',
          strokeWidth: width,
        },
      };
    }
    return { kind: 'rectangle', item: { kind: 'line', points: poly, color, width, closed: true } };
  }
  return null;
}
