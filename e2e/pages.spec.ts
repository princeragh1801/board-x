import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

test('add pages from the page bar and switch between them', async ({ page }) => {
  await openBoard(page);
  await drawStroke(page);
  await page.getByTestId('add-page').click();
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
  expect(await elementCount(page)).toBe(0);
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect.poll(() => elementCount(page)).toBe(1);
  await page.getByTestId('toggle-pages').click();
  await expect(page.getByTestId('page-thumb')).toHaveCount(2);
  await expect(page.locator('.bx-thumb img').first()).toBeVisible();
});

test('50 pages stay smooth to switch between', async ({ page }) => {
  await openBoard(page);
  await page.waitForFunction(() => !!window.__boardx?.session);
  // Build 50 pages, each with 30 strokes' worth of text elements.
  await page.evaluate(() => {
    const { session, engine } = window.__boardx!;
    for (let p = 0; p < 50; p++) {
      if (p > 0) session!.addPage();
      for (let i = 0; i < 30; i++)
        engine!.addText({ text: `Page ${p + 1} line ${i}`, x: 100, y: 40 + i * 24 });
    }
    session!.flush();
  });
  await expect(page.getByTestId('page-counter')).toContainText('50 / 50');
  await page.getByTestId('toggle-pages').click();

  const timings = await page.evaluate(async () => {
    const { session } = window.__boardx!;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    const out: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      session!.goToIndex(i);
      await frame();
      out.push(performance.now() - t0);
    }
    return out;
  });
  const sorted = [...timings].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  console.log(`page switch median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`);
  expect(median).toBeLessThan(100);
  expect(p95).toBeLessThan(250);
  await expect(page.getByTestId('page-counter')).toContainText('50 / 50');
  expect(await elementCount(page)).toBe(30);
  await page.screenshot({ path: 'test-results/pages-50.png' });
});
