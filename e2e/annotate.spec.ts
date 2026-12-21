import { test, expect, type Page } from '@playwright/test';
import { openBoard } from './helpers';
import { makePdf } from './fixtures/makePdf';

async function importPdf(page: Page) {
  await page.locator('[data-testid="file-input"]').setInputFiles({
    name: 'handout.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(1),
  });
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
}

async function openTool(page: Page, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(name);
  await page.getByTestId('more-panel').getByRole('button', { name }).click();
}

test('screen shade over an imported page', async ({ page }) => {
  await openBoard(page);
  await importPdf(page);
  await openTool(page, 'Screen shade');
  const shade = page.getByTestId('screen-shade');
  await expect(shade).toBeVisible();
  const before = (await shade.boundingBox())!.height;
  const h = (await page.getByTestId('shade-handle').boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2, h.y - 250, { steps: 5 });
  await page.mouse.up();
  expect((await shade.boundingBox())!.height).toBeLessThan(before - 200);
  await page.screenshot({ path: 'test-results/annotate-shade.png' });
});

test('spotlight over an imported page; you can still write inside it', async ({ page }) => {
  await openBoard(page);
  await importPdf(page);
  await openTool(page, 'Spotlight');
  await expect(page.getByTestId('spotlight')).toBeVisible();
  await page.mouse.move(600, 340);
  await page.mouse.down();
  await page.mouse.move(680, 380, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.__boardx!.engine!.getScene().elements.length))
    .toBe(2);
  await page.screenshot({ path: 'test-results/annotate-spotlight.png' });
});

test('magnifier shows the imported page enlarged', async ({ page }) => {
  await openBoard(page);
  await importPdf(page);
  await openTool(page, 'Magnifier');
  const lens = page.getByTestId('magnifier-lens');
  await expect(lens).toBeVisible();
  await page.waitForTimeout(200);
  // The lens contains dark text pixels from the PDF, not just white.
  const dark = await lens.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100 && d[i + 1] < 100 && d[i + 2] < 100) n++;
    return n;
  });
  expect(dark).toBeGreaterThan(100);
  await page.screenshot({ path: 'test-results/annotate-magnifier.png' });
});

test('reveal card hides part of an imported page and can be dragged away', async ({ page }) => {
  await openBoard(page);
  await importPdf(page);
  await openTool(page, 'Reveal card');
  const card = () =>
    page.evaluate(() =>
      window
        .__boardx!.engine!.getScene()
        .elements.find(
          (e) => (e.customData as { role?: string } | undefined)?.role === 'reveal-card',
        ),
    );
  await expect.poll(async () => !!(await card())).toBe(true);
  const before = (await card())!;
  await page.screenshot({ path: 'test-results/annotate-reveal.png' });
  // Drag it away with the select tool (it is selected after inserting).
  const p = await page.evaluate(({ x, y }) => window.__boardx!.engine!.sceneToClient(x, y), {
    x: (before.x as number) + 40,
    y: (before.y as number) + 20,
  });
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 300, p.y + 200, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => ((await card())!.x as number) - (before.x as number))
    .toBeGreaterThan(200);
});
