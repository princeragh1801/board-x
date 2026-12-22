/** Geometry for the on-screen ruler, protractor and compass (screen px, degrees clockwise). */

export interface Pt {
  x: number;
  y: number;
}

/** CSS pixels per centimetre (96 dpi) */
export const PX_PER_CM = 96 / 2.54;
export const RULER_CM = 20;
export const RULER_LENGTH = RULER_CM * PX_PER_CM;
export const RULER_WIDTH = 84;
export const PROTRACTOR_RADIUS = 190;

const RAD = Math.PI / 180;

export function rotate(p: Pt, deg: number): Pt {
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** A point in an instrument's own frame (origin at its centre, unrotated) → screen. */
export function toScreen(local: Pt, centre: Pt, angle: number): Pt {
  const r = rotate(local, angle);
  return { x: centre.x + r.x, y: centre.y + r.y };
}

export function toLocal(screen: Pt, centre: Pt, angle: number): Pt {
  return rotate({ x: screen.x - centre.x, y: screen.y - centre.y }, -angle);
}

/** Angle of the vector from a to b in degrees (0 = right, clockwise, −180…180). */
export function angleOf(a: Pt, b: Pt): number {
  return Math.atan2(b.y - a.y, b.x - a.x) / RAD;
}

/** Snap an angle to a multiple of `step` when it is within `tolerance` of one. */
export function snapAngle(deg: number, step = 15, tolerance = 3): number {
  const near = Math.round(deg / step) * step;
  return Math.abs(deg - near) <= tolerance ? near : deg;
}

/** Where a pen on the ruler's drawing edge lands: projected onto the edge, within its length. */
export function projectOnRulerEdge(screen: Pt, centre: Pt, angle: number): Pt {
  const local = toLocal(screen, centre, angle);
  const x = Math.max(-RULER_LENGTH / 2, Math.min(RULER_LENGTH / 2, local.x));
  return toScreen({ x, y: -RULER_WIDTH / 2 }, centre, angle);
}

/** Change from one angle to another, the short way round (−180…180). */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** Points along an arc around `centre` (screen), from `start` sweeping `sweep` degrees. */
export function arcPoints(
  centre: Pt,
  radius: number,
  start: number,
  sweep: number,
  stepDeg = 2,
): Pt[] {
  const total = Math.max(-360, Math.min(360, sweep));
  const n = Math.max(2, Math.ceil(Math.abs(total) / stepDeg) + 1);
  return Array.from({ length: n }, (_, i) => {
    const a = (start + (total * i) / (n - 1)) * RAD;
    return { x: centre.x + radius * Math.cos(a), y: centre.y + radius * Math.sin(a) };
  });
}

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** "12.3" (one decimal, no trailing ".0") */
export function oneDecimal(n: number): string {
  return String(Math.round(n * 10) / 10);
}
