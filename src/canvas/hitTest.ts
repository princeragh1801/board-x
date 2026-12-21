/**
 * Engine-independent hit testing for the palm eraser. Works on the common element shape
 * (x, y, width, height, angle, points) shared by vector whiteboard engines.
 */
export interface HitElement {
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  type?: string;
  strokeWidth?: number;
  /** Polyline points relative to (x, y), for freedraw/line/arrow */
  points?: readonly (readonly [number, number])[];
  locked?: boolean;
}

function rotate(px: number, py: number, cx: number, cy: number, angle: number): [number, number] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

export function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Does a circle at (px, py) with radius r (scene units) touch the element? Locked elements never hit. */
export function hitsElement(el: HitElement, px: number, py: number, r: number): boolean {
  if (el.locked) return false;
  // Undo the element's rotation so we can test in its own axis-aligned frame.
  const [x, y] = el.angle
    ? rotate(px, py, el.x + el.width / 2, el.y + el.height / 2, -el.angle)
    : [px, py];
  if (el.points && el.points.length) {
    const reach = r + (el.strokeWidth ?? 1) * 2;
    const pts = el.points;
    if (pts.length === 1)
      return Math.hypot(x - (el.x + pts[0][0]), y - (el.y + pts[0][1])) <= reach;
    for (let i = 1; i < pts.length; i++) {
      const d = distanceToSegment(
        x,
        y,
        el.x + pts[i - 1][0],
        el.y + pts[i - 1][1],
        el.x + pts[i][0],
        el.y + pts[i][1],
      );
      if (d <= reach) return true;
    }
    return false;
  }
  return x >= el.x - r && x <= el.x + el.width + r && y >= el.y - r && y <= el.y + el.height + r;
}
