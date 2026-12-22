import { homography, invert, project, type Point } from '../tools/cards/homography';
import { GRID, markerCells, type Answer } from '../tools/cards/marker';
import type { GrayImage } from '../tools/cards/detect';

/**
 * Synthesises a photo of a class holding up answer cards, as a stand-in for a real camera shot:
 * cards of different sizes and tilts, seen at an angle, held by hands, in front of people, with
 * uneven light, blur and sensor noise. Seeded, so every run gets the same picture.
 */

export interface CardInPhoto {
  id: number;
  answer: Answer;
}

export interface PhotoOptions {
  width?: number;
  height?: number;
  seed?: number;
  /** Card size range in pixels (whole card; the marker is 70% of it) */
  minCard?: number;
  maxCard?: number;
  /** Most tilt away from straight, in degrees */
  maxTilt?: number;
  noise?: number;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const MARGIN = 0.15; // white paper around the marker, as a share of the card

/** Paper (1) or ink (0) at card coordinates (u, v) in 0..1. */
function cardShade(cells: boolean[][], u: number, v: number): number {
  const m = (u - MARGIN) / (1 - 2 * MARGIN);
  const n = (v - MARGIN) / (1 - 2 * MARGIN);
  if (m >= 0 && m < 1 && n >= 0 && n < 1) {
    return cells[Math.floor(n * GRID)][Math.floor(m * GRID)] ? 0 : 1;
  }
  // The small letters printed by each edge
  const letter = (cu: number, cv: number) => Math.abs(u - cu) < 0.025 && Math.abs(v - cv) < 0.03;
  if (letter(0.5, 0.065) || letter(0.935, 0.5) || letter(0.5, 0.935) || letter(0.065, 0.5))
    return 0.1;
  return 1;
}

export function renderClassPhoto(
  cards: readonly CardInPhoto[],
  opts: PhotoOptions = {},
): GrayImage {
  const width = opts.width ?? 1920;
  const height = opts.height ?? 1080;
  const rand = rng(opts.seed ?? 7);
  const minCard = opts.minCard ?? 72;
  const maxCard = opts.maxCard ?? 120;
  const maxTilt = ((opts.maxTilt ?? 20) * Math.PI) / 180;
  const light = (x: number, y: number) => 0.72 + 0.4 * (x / width) + 0.12 * Math.sin(y / 170);
  const img = new Float32Array(width * height);

  // Classroom: wall, then people behind the cards (dark clothes and hair)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) img[y * width + x] = 150 * light(x, y);
  }
  const blob = (cx: number, cy: number, rx: number, ry: number, value: number) => {
    for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(height, cy + ry); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(width, cx + rx); x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)
          img[y * width + x] = value * light(x, y);
      }
    }
  };

  const cols = Math.ceil(Math.sqrt((cards.length * width) / height));
  const rows = Math.ceil(cards.length / cols);
  const cw = width / cols;
  const ch = height / rows;
  cards.forEach((_, i) => {
    const cx = (i % cols) * cw + cw / 2;
    const cy = Math.floor(i / cols) * ch + ch / 2;
    blob(cx + (rand() - 0.5) * 40, cy + ch * 0.25, cw * 0.32, ch * 0.45, 40 + rand() * 50);
    blob(cx + (rand() - 0.5) * 30, cy - ch * 0.15, cw * 0.12, ch * 0.18, 30 + rand() * 30);
  });

  cards.forEach((card, i) => {
    const size = minCard + rand() * (maxCard - minCard);
    const cx = (i % cols) * cw + cw / 2 + (rand() - 0.5) * (cw - size) * 0.6;
    const cy = Math.floor(i / cols) * ch + ch / 2 + (rand() - 0.5) * (ch - size) * 0.6;
    // Holding answer B (right edge up) means turning the card a quarter turn anticlockwise
    const angle = (-card.answer * Math.PI) / 2 + (rand() * 2 - 1) * maxTilt;
    const corner = (sx: number, sy: number): Point => {
      const x = sx * size * (0.5 + (rand() - 0.5) * 0.12);
      const y = sy * size * (0.5 + (rand() - 0.5) * 0.12);
      return {
        x: cx + x * Math.cos(angle) - y * Math.sin(angle),
        y: cy + x * Math.sin(angle) + y * Math.cos(angle),
      };
    };
    const quad = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const h = homography(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      quad,
    );
    const inv = h && invert(h);
    if (!inv) return;
    const cells = markerCells(card.id);
    const xs = quad.map((p) => p.x);
    const ys = quad.map((p) => p.y);
    for (
      let y = Math.max(0, Math.floor(Math.min(...ys)));
      y < Math.min(height, Math.max(...ys));
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(Math.min(...xs)));
        x < Math.min(width, Math.max(...xs));
        x++
      ) {
        let paper = 0;
        let hits = 0;
        for (const oy of [0.25, 0.75]) {
          for (const ox of [0.25, 0.75]) {
            const p = project(inv, x + ox, y + oy);
            if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) continue;
            hits++;
            paper += cardShade(cells, p.x, p.y);
          }
        }
        if (!hits) continue;
        const shade = paper / hits;
        const value = (35 + 200 * shade) * light(x, y);
        img[y * width + x] = (img[y * width + x] * (4 - hits) + value * hits) / 4;
      }
    }
    // A thumb over the card's bottom margin, clear of the marker
    const thumb = project(h!, 0.2 + rand() * 0.6, 0.97);
    blob(thumb.x, thumb.y, size * 0.07, size * 0.05, 95);
  });

  // Camera softness and sensor noise
  const blurred = new Float32Array(img.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || xx < 0 || yy >= height || xx >= width) continue;
          s += img[yy * width + xx];
          n++;
        }
      }
      blurred[y * width + x] = s / n;
    }
  }
  const noise = opts.noise ?? 8;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) {
    const n = (rand() + rand() + rand() - 1.5) * noise;
    data[i] = Math.max(0, Math.min(255, Math.round(blurred[i] + n)));
  }
  return { data, width, height };
}

/** 30 students, card numbers 1–30, answers spread over A–D. */
export function classOf(n: number, seed = 3): CardInPhoto[] {
  const rand = rng(seed);
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    answer: Math.floor(rand() * 4) as Answer,
  }));
}
