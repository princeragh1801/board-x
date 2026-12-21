import { test, expect } from '@playwright/test';
import { openBoard } from './helpers';
import { makePdf } from './fixtures/makePdf';

// 1×1 red PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);

test('a 30-page PDF imports in under 10 seconds, one board page per PDF page', async ({ page }) => {
  test.setTimeout(60_000);
  const pdf = await makePdf(30);
  await openBoard(page);
  const started = Date.now();
  await page.locator('[data-testid="file-input"]').setInputFiles({
    name: 'chapter.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  });
  await expect(page.getByTestId('page-counter')).toContainText('2 / 31', { timeout: 10_000 });
  const seconds = (Date.now() - started) / 1000;
  console.log(`30-page PDF imported in ${seconds.toFixed(1)} s`);
  expect(seconds).toBeLessThan(10);
  const els = await page.evaluate(() => window.__boardx!.engine!.getScene().elements);
  expect(els).toHaveLength(1);
  expect(els[0]).toMatchObject({ type: 'image', locked: true });
  await expect(page.getByTestId('import-result')).toContainText('Added 30 pages');
  // You can write on top of the imported page.
  await page.mouse.move(500, 300);
  await page.mouse.down();
  await page.mouse.move(700, 350, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__boardx!.engine!.getScene().elements.length))
    .toBe(2);
  await page.screenshot({ path: 'test-results/import-pdf.png' });
});

test('pick an image from More → Open PDF or picture', async ({ page }) => {
  await openBoard(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('more-panel').getByRole('button', { name: 'Open PDF or picture' }).click();
  await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG });
  await expect
    .poll(() =>
      page.evaluate(() => window.__boardx!.engine!.getScene().elements.map((e) => e.type)),
    )
    .toEqual(['image']);
});

test('drag and drop a PDF onto the board', async ({ page }) => {
  const pdf = await makePdf(2);
  await openBoard(page);
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'two.pdf', { type: 'application/pdf' }));
    const target = document.querySelector('.excalidraw__canvas.interactive')!;
    for (const type of ['dragenter', 'dragover', 'drop'])
      target.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
  }, pdf.toString('base64'));
  await expect(page.getByTestId('page-counter')).toContainText('2 / 3');
});
