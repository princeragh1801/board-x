import type { Page } from '@playwright/test';

export interface Run {
  y: number;
  x1: number;
  x2: number;
}

/**
 * "Handwriting" for tests: a word rendered in the page, traced as short horizontal pen strokes
 * (one per row of ink, every few pixels), so it is real ink that looks like the word.
 */
export function wordRuns(
  page: Page,
  word: string,
  font: string,
  size = 72,
  step = 4,
): Promise<Run[]> {
  return page.evaluate(
    ([word, font, size, step]) => {
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d')!;
      ctx.font = `bold ${size}px ${font}`;
      const w = Math.ceil(ctx.measureText(word).width) + 20;
      const h = Math.ceil(size * 1.6);
      c.width = w;
      c.height = h;
      ctx.font = `bold ${size}px ${font}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(word, 10, h / 2);
      const data = ctx.getImageData(0, 0, w, h).data;
      const runs: { y: number; x1: number; x2: number }[] = [];
      for (let y = 0; y < h; y += step) {
        let start = -1;
        for (let x = 0; x <= w; x++) {
          const on = x < w && data[(y * w + x) * 4 + 3] > 128;
          if (on && start < 0) start = x;
          if (!on && start >= 0) {
            runs.push({ y, x1: start, x2: Math.max(start + 1, x - 1) });
            start = -1;
          }
        }
      }
      return runs;
    },
    [word, font, size, step] as const,
  );
}

/** Write the runs with the mouse as pen strokes, with the word's top-left at (x, y). */
export async function writeRuns(page: Page, runs: readonly Run[], x: number, y: number) {
  for (const r of runs) {
    await page.mouse.move(x + r.x1, y + r.y);
    await page.mouse.down();
    await page.mouse.move(x + r.x2, y + r.y, { steps: 2 });
    await page.mouse.up();
  }
}

export const DEVANAGARI_FONT =
  '"Kohinoor Devanagari", "Devanagari Sangam MN", "Noto Sans Devanagari", sans-serif';
export const LATIN_FONT = 'Arial, Helvetica, sans-serif';
