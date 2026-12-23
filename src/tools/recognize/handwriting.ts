import type { InkStroke, Rect, SceneItem } from '../../canvas/types';

/**
 * On-device handwriting reading (T32). Pen strokes are drawn as clean black lines on a white
 * image and read by Tesseract (Apache-2.0) running in a Web Worker, with its English and Hindi
 * data bundled in the app (public/ocr, cached by the service worker), so it works offline.
 * The reader is behind `readHandwriting`, so a dedicated handwriting model can replace it later.
 */

export type HandwritingLang = 'eng' | 'hin';
export const HANDWRITING_LANGS: readonly HandwritingLang[] = ['eng', 'hin'];

/** Devanagari UI languages read Hindi by default; everything else reads English. */
export function defaultHandwritingLang(uiLanguage: string): HandwritingLang {
  return uiLanguage === 'hi' || uiLanguage === 'mr' ? 'hin' : 'eng';
}

export function inkBounds(strokes: readonly InkStroke[]): Rect {
  const pts = strokes.flatMap((s) => s.points);
  if (!pts.length) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * How many lines of writing: strokes whose heights overlap (letters, dots, matras and the
 * Devanagari top line) belong to the same line.
 */
export function countLines(strokes: readonly InkStroke[]): number {
  // Each stroke covers its height plus the pen's own thickness (a "−" is not zero pixels tall)
  const spans = strokes
    .filter((s) => s.points.length)
    .map((s) => {
      const ys = s.points.map((p) => p.y);
      const pad = inkThickness(s.width) / 2;
      return [Math.min(...ys) - pad, Math.max(...ys) + pad] as [number, number];
    })
    .sort((a, b) => a[0] - b[0]);
  if (!spans.length) return 0;
  const tallest = Math.max(...spans.map(([a, b]) => b - a));
  const merged: [number, number][] = [];
  for (const [top, bottom] of spans) {
    const last = merged[merged.length - 1];
    // Small gaps (a dot above an i, a matra) don't start a new line
    if (last && top <= last[1] + tallest * 0.25) last[1] = Math.max(last[1], bottom);
    else merged.push([top, bottom]);
  }
  // A "line" much shorter than the tallest is a stray mark, not writing
  return Math.max(1, merged.filter(([a, b]) => b - a >= tallest * 0.3).length);
}

/** How thick a pen stroke looks on the board (scene px) for its width setting (1, 2 or 4). */
export const inkThickness = (width: number) => Math.max(2, width * 3);

/** Line height in the image Tesseract reads best (px) */
const LINE_PX = 64;
const PAD = 24;

export interface InkLayout {
  box: Rect;
  lines: number;
  scale: number;
  width: number;
  height: number;
  lineWidth: number;
}

/** Scale the writing so each line is about 64 px tall, with clean, even strokes. */
export function inkLayout(strokes: readonly InkStroke[]): InkLayout {
  const box = inkBounds(strokes);
  const lines = countLines(strokes);
  const lineHeight = Math.max(1, box.height / Math.max(1, lines));
  const scale = Math.min(6, Math.max(0.1, LINE_PX / lineHeight));
  return {
    box,
    lines,
    scale,
    width: Math.ceil(box.width * scale + PAD * 2),
    height: Math.ceil(box.height * scale + PAD * 2),
    // The pen's real thickness at this scale, kept readable
    lineWidth: Math.max(2.5, Math.min(8, inkThickness(strokes[0]?.width ?? 2) * scale)),
  };
}

/** Draw the strokes black on white, ready to read. */
export function renderInk(
  strokes: readonly InkStroke[],
  doc: Document = document,
): HTMLCanvasElement {
  const l = inkLayout(strokes);
  const canvas = doc.createElement('canvas');
  canvas.width = Math.min(l.width, 4096);
  canvas.height = Math.min(l.height, 4096);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineWidth = l.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const at = (p: { x: number; y: number }) =>
    [(p.x - l.box.x) * l.scale + PAD, (p.y - l.box.y) * l.scale + PAD] as const;
  for (const s of strokes) {
    if (s.points.length === 1) {
      const [x, y] = at(s.points[0]);
      ctx.beginPath();
      ctx.arc(x, y, l.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    s.points.forEach((p, i) => (i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))));
    ctx.stroke();
  }
  return canvas;
}

/** Text that replaces the strokes: same place, same colour, about as big as the writing. */
export function textItemFor(strokes: readonly InkStroke[], text: string): SceneItem {
  const box = inkBounds(strokes);
  const lines = Math.max(1, text.split('\n').length);
  const fontSize = Math.round(Math.min(160, Math.max(16, (box.height / lines) * 0.75)));
  return {
    kind: 'text',
    text,
    x: box.x,
    y: box.y,
    fontSize,
    color: strokes[0]?.color,
    font: 'sans',
  };
}

/** Tidy what was read: no stray spaces or empty lines. */
export function cleanReading(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

// A tiny WebAssembly module that uses SIMD: the reader needs it (every Chromium since 2021).
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);

export function canReadHandwriting(): boolean {
  try {
    return typeof Worker !== 'undefined' && WebAssembly.validate(SIMD_PROBE);
  } catch {
    return false;
  }
}

type TesseractWorker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;
let worker: {
  lang: HandwritingLang;
  ready: Promise<TesseractWorker>;
  /** block: one block of writing (handwriting); page: a printed page with columns and headings */
  mode: 'block' | 'page';
} | null = null;

/** The worker, set to read one block of writing or a whole printed page */
async function workerIn(lang: HandwritingLang, mode: 'block' | 'page'): Promise<TesseractWorker> {
  const w = await getWorker(lang);
  if (worker && worker.mode !== mode) {
    const T = await import('tesseract.js');
    await w.setParameters({
      tessedit_pageseg_mode: mode === 'page' ? T.PSM.AUTO : T.PSM.SINGLE_BLOCK,
    });
    worker.mode = mode;
  }
  return w;
}

function getWorker(lang: HandwritingLang): Promise<TesseractWorker> {
  if (worker?.lang === lang) return worker.ready;
  const old = worker;
  const ready = (async () => {
    if (old) void old.ready.then((w) => w.terminate()).catch(() => undefined);
    const T = await import('tesseract.js');
    // Absolute URLs: the worker loads the core and language data relative to itself otherwise
    const url = (path: string) =>
      new URL(`${import.meta.env.BASE_URL}ocr/${path}`, location.href).href;
    const w = await T.createWorker(lang, T.OEM.LSTM_ONLY, {
      workerPath: url('worker.min.js'),
      corePath: url('tesseract-core-simd-lstm.wasm.js'),
      langPath: url('lang'),
      gzip: true,
      cacheMethod: 'none',
      workerBlobURL: false,
    });
    await w.setParameters({ tessedit_pageseg_mode: T.PSM.SINGLE_BLOCK });
    return w;
  })();
  worker = { lang, ready, mode: 'block' };
  // A failed start can be tried again
  ready.catch(() => worker?.ready === ready && (worker = null));
  return ready;
}

export interface Reading {
  text: string;
  /** 0–100 */
  confidence: number;
}

/** Read the writing in an image, on this device. */
export async function readHandwriting(
  image: HTMLCanvasElement,
  lang: HandwritingLang,
): Promise<Reading> {
  const w = await workerIn(lang, 'block');
  const { data } = await w.recognize(image);
  return { text: cleanReading(data.text), confidence: Math.round(data.confidence) };
}

/** One line of a printed page: its text, place and paragraph (for the lesson from a photo) */
export interface PrintedLine {
  text: string;
  top: number;
  height: number;
  paragraph: number;
  confidence: number;
}

/** Below this a word is more likely noise than text (numbers in a Hindi page, page edges) */
const WORD_SURE = 30;

/**
 * One line from its words: unsure words are left out (not the whole line), and the line's size
 * is its words' typical height, which stays right when the photo is a little tilted.
 */
export function pageLine(
  words: readonly { text: string; confidence: number; bbox: { y0: number; y1: number } }[],
): { text: string; height: number; confidence: number } | null {
  const kept = words.filter((w) => w.text.trim() && w.confidence >= WORD_SURE);
  if (!kept.length) return null;
  const heights = kept.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
  const chars = kept.reduce((n, w) => n + w.text.length, 0);
  return {
    text: kept.map((w) => w.text.trim()).join(' '),
    height: heights[Math.floor(heights.length / 2)],
    confidence: Math.round(kept.reduce((n, w) => n + w.confidence * w.text.length, 0) / chars),
  };
}

/** Read a printed page (a photo of a textbook) line by line, on this device. */
export async function readPrintedPage(
  image: HTMLCanvasElement,
  lang: HandwritingLang,
): Promise<PrintedLine[]> {
  const w = await workerIn(lang, 'page');
  const { data } = await w.recognize(image, {}, { text: false, blocks: true });
  const lines: PrintedLine[] = [];
  let paragraph = 0;
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      paragraph++;
      for (const line of para.lines) {
        const read = pageLine(line.words);
        if (read) lines.push({ ...read, top: line.bbox.y0, paragraph });
      }
    }
  }
  return lines;
}
