import { expect, test, type Page } from '@playwright/test';
import { openBoard } from './helpers';
import { DEVANAGARI_FONT, LATIN_FONT, wordRuns } from './handwriting';

async function openTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

const types = (page: Page) =>
  page.evaluate(() =>
    (
      window.__boardx!.engine!.getScene().elements as unknown as {
        type: string;
        isDeleted?: boolean;
      }[]
    )
      .filter((e) => !e.isDeleted)
      .map((e) => e.type),
  );

/** A rough shape drawn with the mouse through these points */
async function drawThrough(page: Page, pts: { x: number; y: number }[]) {
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y, { steps: 3 });
  await page.mouse.up();
}

test('smart shapes: a rough circle and box become clean shapes, and one tap brings the drawing back', async ({
  page,
}, testInfo) => {
  await openBoard(page);
  await openTool(page, 'shape', 'Smart shapes');
  await expect(page.getByRole('status').filter({ hasText: 'Smart shapes on' })).toBeVisible();

  const circle = Array.from({ length: 40 }, (_, i) => {
    const t = (i / 39) * Math.PI * 2.04;
    const wob = i % 3 === 0 ? 5 : -3;
    return { x: 640 + (110 + wob) * Math.cos(t), y: 330 + (100 - wob) * Math.sin(t) };
  });
  await drawThrough(page, circle);
  await expect(page.getByTestId('shape-toast')).toHaveText(/Recognised: circle/);
  await expect.poll(() => types(page)).toEqual(['ellipse']);

  await drawThrough(page, [
    { x: 820, y: 200 },
    { x: 1030, y: 206 },
    { x: 1026, y: 340 },
    { x: 815, y: 336 },
    { x: 822, y: 208 },
  ]);
  await expect(page.getByTestId('shape-toast')).toHaveText(/Recognised: rectangle/);
  await expect.poll(() => types(page)).toEqual(['ellipse', 'rectangle']);
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('shapes.png') });

  await page.getByTestId('shape-undo').click();
  await expect.poll(() => types(page)).toEqual(['ellipse', 'freedraw']);

  // Writing isn't touched
  await drawThrough(page, [
    { x: 800, y: 500 },
    { x: 830, y: 560 },
    { x: 860, y: 500 },
    { x: 890, y: 560 },
  ]);
  await expect.poll(() => types(page)).toEqual(['ellipse', 'freedraw', 'freedraw']);

  // Off again: shapes stay as drawn
  await openTool(page, 'shape', 'Smart shapes');
  await drawThrough(
    page,
    circle.map((p) => ({ x: p.x - 160, y: p.y + 200 })),
  );
  await expect.poll(() => types(page)).toEqual(['ellipse', 'freedraw', 'freedraw', 'freedraw']);
});

async function writeWord(page: Page, word: string, font: string) {
  const runs = await wordRuns(page, word, font);
  await page.evaluate((runs) => {
    const engine = window.__boardx!.engine!;
    const view = engine.getViewportRect();
    const ox = view.x + 200;
    const oy = view.y + 150;
    engine.addItems(
      runs.map((r) => ({
        kind: 'ink' as const,
        points: [
          { x: ox + r.x1, y: oy + r.y },
          { x: ox + r.x2, y: oy + r.y },
        ],
        color: '#1b1f24',
        width: 2 as const,
      })),
    );
  }, runs);
}

test('handwriting to text reads English and Hindi on the device and replaces the ink', async ({
  page,
}, testInfo) => {
  await openBoard(page);
  await writeWord(page, 'HELLO', LATIN_FONT);
  await openTool(page, 'handwriting', 'Handwriting to text');
  const dialog = page.getByTestId('handwriting');
  await expect(dialog.getByTestId('hw-status')).toHaveAttribute('data-status', 'done', {
    timeout: 30_000,
  });
  await expect(dialog.getByTestId('hw-text')).toHaveValue('HELLO');
  await page.screenshot({ path: testInfo.outputPath('reading.png') });
  await dialog.getByRole('button', { name: 'Put text on the board' }).click();
  await expect.poll(() => types(page)).toEqual(['text']);
  const text = await page.evaluate(() =>
    (window.__boardx!.engine!.getScene().elements as unknown as { type: string; text?: string }[])
      .filter((e) => e.type === 'text')
      .map((e) => e.text),
  );
  expect(text).toEqual(['HELLO']);

  // One undo brings the handwriting back
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await types(page)).every((t) => t === 'freedraw')).toBe(true);
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.deleteElements(engine.elementIds());
  });

  await writeWord(page, 'भारत', DEVANAGARI_FONT);
  await openTool(page, 'handwriting', 'Handwriting to text');
  await dialog.getByRole('radio', { name: 'Hindi' }).click();
  await expect(dialog.getByTestId('hw-status')).toHaveAttribute('data-status', 'done', {
    timeout: 30_000,
  });
  await expect(dialog.getByTestId('hw-text')).toHaveValue('भारत');
});
