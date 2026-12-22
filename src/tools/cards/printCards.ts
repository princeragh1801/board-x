import { ANSWER_LETTERS, GRID, MAX_CARDS, markerCells } from './marker';

/**
 * Printable answer cards: one per A4 page, a 15 cm marker (readable by a 1080p camera from the
 * back of a classroom), the letters A–D by the edges, each printed upright for the student holding
 * that edge at the top, and the card number and student's name small in a corner.
 */

const MM = 72 / 25.4;
const PAGE_W = 210 * MM;
const PAGE_H = 297 * MM;
const MARKER = 150 * MM;

export interface CardLabelImage {
  png: Uint8Array;
  width: number;
  height: number;
}

export interface PrintOptions {
  /** Names for cards 1, 2, … (an empty list prints numbered cards only) */
  names: readonly string[];
  /** How many cards when there are no names */
  count: number;
  /** "Card {n}" in the UI language, for the corner label */
  cardLabel: (n: number) => string;
  /** Draws a label as an image (canvas), so names in any script print correctly */
  renderLabel?: (text: string) => Promise<CardLabelImage | null>;
}

export function cardCount(opts: Pick<PrintOptions, 'names' | 'count'>): number {
  return Math.max(1, Math.min(MAX_CARDS, opts.names.length || opts.count));
}

export async function buildCardsPdf(opts: PrintOptions): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0, 0, 0);
  const grey = rgb(0.35, 0.35, 0.35);
  const left = (PAGE_W - MARKER) / 2;
  const top = (PAGE_H + MARKER) / 2; // PDF y grows upwards
  const cell = MARKER / GRID;
  const n = cardCount(opts);

  for (let id = 1; id <= n; id++) {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    markerCells(id).forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) {
          // Slight overlap so neighbouring cells print as one solid area
          page.drawRectangle({
            x: left + c * cell - 0.2,
            y: top - (r + 1) * cell - 0.2,
            width: cell + 0.4,
            height: cell + 0.4,
            color: black,
          });
        }
      }),
    );

    // Letters: each upright when its edge is held at the top
    const size = 30;
    const gap = 17 * MM;
    const cx = PAGE_W / 2;
    const cy = PAGE_H / 2;
    const half = MARKER / 2 + gap;
    const letter = (ch: string, x: number, y: number, rotate: number) => {
      const w = bold.widthOfTextAtSize(ch, size);
      // Position so the glyph is centred on (x, y) after rotating about its baseline start
      const rad = (rotate * Math.PI) / 180;
      const ox = -w / 2;
      const oy = -size * 0.35;
      page.drawText(ch, {
        x: x + ox * Math.cos(rad) - oy * Math.sin(rad),
        y: y + ox * Math.sin(rad) + oy * Math.cos(rad),
        size,
        font: bold,
        color: grey,
        rotate: degrees(rotate),
      });
    };
    letter(ANSWER_LETTERS[0], cx, cy + half, 0); // A: top
    letter(ANSWER_LETTERS[1], cx + half, cy, -90); // B: right edge; upright once the card is turned left
    letter(ANSWER_LETTERS[2], cx, cy - half, 180); // C: bottom
    letter(ANSWER_LETTERS[3], cx - half, cy, 90); // D: left edge; upright once turned right

    // Number (and name) in the top-left corner, away from the letters
    const name = opts.names[id - 1];
    const label = name ? `${opts.cardLabel(id)} · ${name}` : opts.cardLabel(id);
    const image = opts.renderLabel ? await opts.renderLabel(label) : null;
    if (image) {
      const png = await pdf.embedPng(image.png);
      const h = 7 * MM;
      const w = (image.width / image.height) * h;
      page.drawImage(png, {
        x: 12 * MM,
        y: PAGE_H - 12 * MM - h,
        width: Math.min(w, 80 * MM),
        height: h,
      });
    } else {
      const ascii = label.replace(/[^\x20-\x7e]/g, '').trim() || String(id);
      page.drawText(ascii, { x: 12 * MM, y: PAGE_H - 18 * MM, size: 12, font: bold, color: grey });
    }
  }
  return pdf.save();
}

/** Canvas-drawn label in the app's fonts (browser only). */
export async function renderLabelWithCanvas(text: string): Promise<CardLabelImage | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const font =
    'bold 48px "Noto Sans", "Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Bengali", sans-serif';
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(text).width) + 8;
  canvas.width = width;
  canvas.height = 64;
  ctx.font = font;
  ctx.fillStyle = '#595959';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 4, 32);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) return null;
  return { png: new Uint8Array(await blob.arrayBuffer()), width, height: 64 };
}

/** Which student holds which card, remembered from the last print. */
const ROSTER_KEY = 'boardx.cardRoster';

export function saveRoster(names: readonly string[]): void {
  localStorage.setItem(ROSTER_KEY, JSON.stringify(names));
}

export function loadRoster(): string[] {
  try {
    const names = JSON.parse(localStorage.getItem(ROSTER_KEY) ?? '[]');
    return Array.isArray(names) ? names.filter((n) => typeof n === 'string') : [];
  } catch {
    return [];
  }
}
