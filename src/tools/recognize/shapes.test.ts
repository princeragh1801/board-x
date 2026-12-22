import { recognizeShape, simplify } from './shapes';

type Pt = { x: number; y: number };

/** Repeatable "hand wobble" */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5;
  };
}

const wobble = (pts: Pt[], amount: number, seed = 1) => {
  const r = rng(seed);
  return pts.map((p) => ({ x: p.x + r() * amount, y: p.y + r() * amount }));
};

/** Points every `step` px along a polyline */
function along(corners: Pt[], step = 6): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 0; k < n; k++)
      out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  out.push(corners[corners.length - 1]);
  return out;
}

function ellipsePts(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  turn = 1.02,
  start = 0.3,
): Pt[] {
  return Array.from({ length: 80 }, (_, i) => {
    const t = start + (i / 79) * Math.PI * 2 * turn;
    return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) };
  });
}

const kind = (pts: Pt[]) => recognizeShape(pts, '#000', 3)?.kind ?? null;

describe('shape recognition', () => {
  it('recognises rough circles and ellipses, and makes circles round', () => {
    expect(kind(wobble(ellipsePts(300, 300, 120, 115), 6))).toBe('circle');
    expect(kind(wobble(ellipsePts(300, 300, 180, 80), 6, 2))).toBe('ellipse');
    // A circle that doesn't quite close
    expect(kind(wobble(ellipsePts(300, 300, 100, 100, 0.93), 4, 3))).toBe('circle');
    const circle = recognizeShape(wobble(ellipsePts(300, 300, 120, 110), 4), '#e03131', 3)!;
    expect(circle.item).toMatchObject({ kind: 'ellipse', color: '#e03131', outline: 3 });
    const r = (circle.item as { rect: { width: number; height: number } }).rect;
    expect(r.width).toBe(r.height);
  });

  it('recognises rectangles, triangles and diamonds', () => {
    const rect = along([
      { x: 100, y: 100 },
      { x: 420, y: 104 },
      { x: 418, y: 300 },
      { x: 98, y: 296 },
      { x: 102, y: 108 },
    ]);
    const r = recognizeShape(wobble(rect, 5), '#000', 3)!;
    expect(r.kind).toBe('rectangle');
    expect(r.item).toMatchObject({ kind: 'rect', backgroundColor: 'transparent', strokeWidth: 3 });

    const tri = along([
      { x: 300, y: 80 },
      { x: 460, y: 360 },
      { x: 140, y: 356 },
      { x: 296, y: 90 },
    ]);
    expect(kind(wobble(tri, 5))).toBe('triangle');

    const diamond = along([
      { x: 300, y: 100 },
      { x: 450, y: 250 },
      { x: 300, y: 400 },
      { x: 150, y: 250 },
      { x: 296, y: 106 },
    ]);
    expect(kind(wobble(diamond, 5))).toBe('diamond');

    // A rectangle drawn at a slant keeps its slant
    const tilted = along([
      { x: 200, y: 100 },
      { x: 400, y: 200 },
      { x: 350, y: 300 },
      { x: 150, y: 200 },
      { x: 198, y: 106 },
    ]);
    expect(recognizeShape(wobble(tilted, 3), '#000', 3)?.item).toMatchObject({
      kind: 'line',
      closed: true,
    });
  });

  it('straightens lines, snapping nearly level ones, and recognises a one-stroke arrow', () => {
    const level = recognizeShape(
      wobble(
        along([
          { x: 100, y: 200 },
          { x: 500, y: 215 },
        ]),
        3,
      ),
      '#000',
      3,
    )!;
    expect(level.kind).toBe('line');
    const [a, b] = (level.item as unknown as { points: Pt[] }).points;
    expect(b.y).toBe(a.y);
    const slope = recognizeShape(
      along([
        { x: 100, y: 100 },
        { x: 400, y: 300 },
      ]),
      '#000',
      3,
    )!;
    expect((slope.item as unknown as { points: Pt[] }).points[1]).toEqual({ x: 400, y: 300 });

    const arrow = along([
      { x: 100, y: 300 },
      { x: 400, y: 302 },
      { x: 360, y: 270 },
      { x: 401, y: 301 },
      { x: 362, y: 334 },
    ]);
    const r = recognizeShape(wobble(arrow, 2), '#000', 3)!;
    expect(r.kind).toBe('arrow');
    expect(r.item).toMatchObject({ kind: 'line', arrow: true });
  });

  it('leaves handwriting, scribbles and small marks as ink', () => {
    // An "S" curve
    const s = Array.from({ length: 60 }, (_, i) => ({
      x: 200 + 60 * Math.sin((i / 59) * Math.PI * 2),
      y: 100 + i * 4,
    }));
    expect(kind(s)).toBeNull();
    // A zigzag "W"
    const w = along([
      { x: 100, y: 100 },
      { x: 150, y: 250 },
      { x: 200, y: 150 },
      { x: 250, y: 250 },
      { x: 300, y: 100 },
    ]);
    expect(kind(w)).toBeNull();
    // A small "o" written as a letter
    expect(kind(ellipsePts(100, 100, 12, 14))).toBeNull();
    // A five-pointed star
    const star = along(
      Array.from({ length: 11 }, (_, i) => {
        const t = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 ? 60 : 150;
        return { x: 300 + r * Math.cos(t), y: 300 + r * Math.sin(t) };
      }),
    );
    expect(kind(star)).toBeNull();
    // A wild scribble
    const r = rng(9);
    expect(
      kind(Array.from({ length: 50 }, () => ({ x: 300 + r() * 300, y: 300 + r() * 300 }))),
    ).toBeNull();
  });

  it('is steady across many different wobbles', () => {
    const rect = along([
      { x: 100, y: 100 },
      { x: 420, y: 100 },
      { x: 420, y: 300 },
      { x: 100, y: 300 },
      { x: 104, y: 104 },
    ]);
    const tri = along([
      { x: 300, y: 80 },
      { x: 460, y: 360 },
      { x: 140, y: 360 },
      { x: 300, y: 86 },
    ]);
    const kinds = { circle: 0, rectangle: 0, triangle: 0 };
    for (let seed = 1; seed <= 20; seed++) {
      if (kind(wobble(ellipsePts(300, 300, 120, 120), 8, seed)) === 'circle') kinds.circle++;
      if (kind(wobble(rect, 6, seed)) === 'rectangle') kinds.rectangle++;
      if (kind(wobble(tri, 6, seed)) === 'triangle') kinds.triangle++;
    }
    expect(kinds).toEqual({ circle: 20, rectangle: 20, triangle: 20 });
  });

  it('simplifies a polyline to its corners', () => {
    expect(
      simplify(
        along([
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
        ]),
        2,
      ),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
  });
});
