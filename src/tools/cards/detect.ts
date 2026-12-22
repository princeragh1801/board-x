import { homography, project, type Matrix3, type Point } from './homography';
import { BITS, GRID, decodeBits, type Answer } from './marker';

/**
 * Finds answer cards in a grayscale picture of the class and reads each card's number and the
 * answer (which edge is held up). Pure TypeScript, so it runs offline on panels, phones and in
 * tests:
 *
 *   1. adaptive threshold (lighting varies across a classroom)
 *   2. connected dark regions → candidates the size of a card's black frame
 *   3. four corners per candidate → a homography from the 7×7 marker grid to the picture
 *   4. sample every cell, check the black frame, decode the 5×5 code (2 misread cells allowed)
 *   5. the card edge pointing most upward in the picture is the answer
 */

export interface DetectedCard {
  id: number;
  answer: Answer;
  /** Marker corners in the picture, clockwise from the card's A–D corner */
  corners: Point[];
  center: Point;
  errors: number;
}

export interface DetectOptions {
  /** Smallest marker side to look for, in pixels */
  minSide?: number;
  /** Largest, as a share of the picture's shorter side */
  maxSideRatio?: number;
}

export interface GrayImage {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

/** Grayscale from RGBA pixels (camera frames, canvas image data). */
export function toGray(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): GrayImage {
  const data = new Uint8Array(width * height);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) {
    data[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  }
  return { data, width, height };
}

/** Dark (1) where a pixel is clearly darker than its surroundings. */
export function adaptiveThreshold(img: GrayImage): Uint8Array {
  const { data, width: w, height: h } = img;
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(Math.max(w, h) / 64));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const sum =
        integral[y1 * stride + x1] -
        integral[y0 * stride + x1] -
        integral[y1 * stride + x0] +
        integral[y0 * stride + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = data[y * w + x] < mean - Math.max(6, mean * 0.12) ? 1 : 0;
    }
  }
  return out;
}

interface Component {
  label: number;
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  sumX: number;
  sumY: number;
}

/** Label 8-connected dark regions (two passes with union–find). */
function components(bin: Uint8Array, w: number, h: number) {
  const labels = new Int32Array(w * h);
  const parent: number[] = [0];
  const find = (a: number) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!bin[i]) continue;
      // Neighbours already visited: left, up-left, up, up-right
      const left = x > 0 ? labels[i - 1] : 0;
      const ul = x > 0 && y > 0 ? labels[i - w - 1] : 0;
      const up = y > 0 ? labels[i - w] : 0;
      const ur = x < w - 1 && y > 0 ? labels[i - w + 1] : 0;
      let l = left || ul || up || ur;
      if (!l) {
        l = parent.length;
        parent.push(l);
      } else {
        if (left) union(l, left);
        if (ul) union(l, ul);
        if (up) union(l, up);
        if (ur) union(l, ur);
      }
      labels[i] = l;
    }
  }
  const stats = new Map<number, Component>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!labels[i]) continue;
      const root = find(labels[i]);
      labels[i] = root;
      let s = stats.get(root);
      if (!s) {
        s = { label: root, count: 0, minX: x, maxX: x, minY: y, maxY: y, sumX: 0, sumY: 0 };
        stats.set(root, s);
      }
      s.count++;
      s.sumX += x;
      s.sumY += y;
      if (x < s.minX) s.minX = x;
      if (x > s.maxX) s.maxX = x;
      if (y < s.minY) s.minY = y;
      if (y > s.maxY) s.maxY = y;
    }
  }
  return { labels, stats: [...stats.values()] };
}

/** Four corners of a roughly square blob: farthest points, then farthest from that diagonal. */
function quadCorners(labels: Int32Array, w: number, c: Component): Point[] | null {
  const cx = c.sumX / c.count;
  const cy = c.sumY / c.count;
  const pts: number[] = [];
  for (let y = c.minY; y <= c.maxY; y++) {
    for (let x = c.minX; x <= c.maxX; x++) if (labels[y * w + x] === c.label) pts.push(x, y);
  }
  let best = -1;
  let p1 = { x: 0, y: 0 };
  for (let i = 0; i < pts.length; i += 2) {
    const d = (pts[i] - cx) ** 2 + (pts[i + 1] - cy) ** 2;
    if (d > best) {
      best = d;
      p1 = { x: pts[i], y: pts[i + 1] };
    }
  }
  best = -1;
  let p2 = { x: 0, y: 0 };
  for (let i = 0; i < pts.length; i += 2) {
    const d = (pts[i] - p1.x) ** 2 + (pts[i + 1] - p1.y) ** 2;
    if (d > best) {
      best = d;
      p2 = { x: pts[i], y: pts[i + 1] };
    }
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 4) return null;
  let maxPos = 0;
  let maxNeg = 0;
  let p3: Point | null = null;
  let p4: Point | null = null;
  for (let i = 0; i < pts.length; i += 2) {
    const d = (dx * (pts[i + 1] - p1.y) - dy * (pts[i] - p1.x)) / len;
    if (d > maxPos) {
      maxPos = d;
      p3 = { x: pts[i], y: pts[i + 1] };
    } else if (d < maxNeg) {
      maxNeg = d;
      p4 = { x: pts[i], y: pts[i + 1] };
    }
  }
  // Both sides of the diagonal must be well filled, as in a square seen at an angle
  if (!p3 || !p4 || maxPos < len * 0.25 || -maxNeg < len * 0.25) return null;
  const quad = [p1, p3, p2, p4];
  const mx = quad.reduce((s, p) => s + p.x, 0) / 4;
  const my = quad.reduce((s, p) => s + p.y, 0) / 4;
  // Clockwise on screen (y grows downwards): increasing angle
  quad.sort((a, b) => Math.atan2(a.y - my, a.x - mx) - Math.atan2(b.y - my, b.x - mx));
  // Pixel centres sit half a pixel inside the true outline: push corners out a little
  return quad.map((p) => {
    const vx = p.x - mx;
    const vy = p.y - my;
    const n = Math.hypot(vx, vy) || 1;
    return { x: p.x + (vx / n) * 0.7, y: p.y + (vy / n) * 0.7 };
  });
}

function sampleAt(img: GrayImage, p: Point): number {
  const x = Math.min(img.width - 1, Math.max(0, Math.round(p.x)));
  const y = Math.min(img.height - 1, Math.max(0, Math.round(p.y)));
  return img.data[y * img.width + x];
}

function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** A quarter turn counter-clockwise on the 7×7 grid (continuous coordinates). */
function ccw(p: Point): Point {
  return { x: p.y, y: GRID - p.x };
}

/** Edge midpoints of the card in its own frame: A top, B right, C bottom, D left. */
const EDGES: Point[] = [
  { x: GRID / 2, y: 0 },
  { x: GRID, y: GRID / 2 },
  { x: GRID / 2, y: GRID },
  { x: 0, y: GRID / 2 },
];

function readMarker(img: GrayImage, quad: Point[]): DetectedCard | null {
  const gridCorners = [
    { x: 0, y: 0 },
    { x: GRID, y: 0 },
    { x: GRID, y: GRID },
    { x: 0, y: GRID },
  ];
  const h = homography(gridCorners, quad);
  if (!h) return null;
  const cell = (r: number, c: number) => {
    const v: number[] = [];
    for (const oy of [-0.2, 0, 0.2]) {
      for (const ox of [-0.2, 0, 0.2])
        v.push(sampleAt(img, project(h, c + 0.5 + ox, r + 0.5 + oy)));
    }
    return v.reduce((a, b) => a + b, 0) / v.length;
  };
  // White reference: the paper just outside the black frame
  const outside: number[] = [];
  for (let i = 0; i < GRID; i++) {
    const t = i + 0.5;
    outside.push(
      sampleAt(img, project(h, t, -0.6)),
      sampleAt(img, project(h, t, GRID + 0.6)),
      sampleAt(img, project(h, -0.6, t)),
      sampleAt(img, project(h, GRID + 0.6, t)),
    );
  }
  const values: number[][] = [];
  for (let r = 0; r < GRID; r++) {
    values.push([]);
    for (let c = 0; c < GRID; c++) values[r].push(cell(r, c));
  }
  const border: number[] = [];
  for (let i = 0; i < GRID; i++) {
    border.push(values[0][i], values[GRID - 1][i]);
    if (i > 0 && i < GRID - 1) border.push(values[i][0], values[i][GRID - 1]);
  }
  const white = median(outside);
  const dark = median(border);
  if (white - dark < 25) return null;
  const threshold = (white + dark) / 2;
  if (border.filter((v) => v >= threshold).length > 2) return null;

  let bits = 0;
  for (let r = 0; r < BITS; r++) {
    for (let c = 0; c < BITS; c++)
      if (values[r + 1][c + 1] < threshold) bits |= 1 << (r * BITS + c);
  }
  const decoded = decodeBits(bits);
  if (!decoded) return null;

  // Where each of the card's edges is in the sampled grid, then in the picture
  const center = project(h, GRID / 2, GRID / 2);
  let answer: Answer = 0;
  let mostUp = Infinity;
  EDGES.forEach((edge, i) => {
    let p = edge;
    for (let t = 0; t < decoded.turns; t++) p = ccw(p);
    const q = project(h, p.x, p.y);
    const up = (q.y - center.y) / (Math.hypot(q.x - center.x, q.y - center.y) || 1);
    if (up < mostUp) {
      mostUp = up;
      answer = i as Answer;
    }
  });
  // Corners listed from the card's own top-left (A/D) corner
  let corners = quad.slice();
  for (let t = 0; t < (4 - decoded.turns) % 4; t++) corners = [...corners.slice(1), corners[0]];
  return { id: decoded.id, answer, corners, center, errors: decoded.errors };
}

export function detectCards(img: GrayImage, opts: DetectOptions = {}): DetectedCard[] {
  const { width: w, height: h } = img;
  const minSide = opts.minSide ?? 14;
  const maxSide = Math.min(w, h) * (opts.maxSideRatio ?? 0.9);
  const bin = adaptiveThreshold(img);
  const { labels, stats } = components(bin, w, h);
  const found = new Map<number, DetectedCard & { size: number }>();
  for (const c of stats) {
    const bw = c.maxX - c.minX + 1;
    const bh = c.maxY - c.minY + 1;
    if (bw < minSide || bh < minSide || bw > maxSide || bh > maxSide) continue;
    if (bw > bh * 3 || bh > bw * 3) continue;
    // A frame plus some code cells fills part of its box, never all of it or almost none
    const fill = c.count / (bw * bh);
    if (fill < 0.15 || fill > 0.92) continue;
    const quad = quadCorners(labels, w, c);
    if (!quad) continue;
    const card = readMarker(img, quad);
    if (!card) continue;
    const size = bw * bh;
    const prev = found.get(card.id);
    if (!prev || card.errors < prev.errors || (card.errors === prev.errors && size > prev.size)) {
      found.set(card.id, { ...card, size });
    }
  }
  return [...found.values()].map(({ size: _size, ...card }) => card).sort((a, b) => a.id - b.id);
}

export type { Matrix3, Point };
