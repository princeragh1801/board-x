import type { Page } from '@playwright/test';

/**
 * Open the board. Unless `firstLaunch` is set, the device is marked as already onboarded so the
 * first-launch guide doesn't sit over the board in tests about other features.
 */
export async function openBoard(page: Page, path = '/', opts: { firstLaunch?: boolean } = {}) {
  if (!opts.firstLaunch) {
    await page.addInitScript(() => {
      const key = 'boardx.settings';
      const s = JSON.parse(localStorage.getItem(key) ?? '{}');
      localStorage.setItem(key, JSON.stringify({ ...s, onboarded: true }));
    });
  }
  await page.goto(path);
  await page.waitForFunction(() => !!window.__boardx?.engine && !!window.__boardx?.session);
}

/** Draw a diagonal stroke centred on (cx, cy) in page coordinates. */
export async function drawStroke(page: Page, cx = 640, cy = 360, len = 160) {
  await page.mouse.move(cx - len / 2, cy - len / 4);
  await page.mouse.down();
  await page.mouse.move(cx + len / 2, cy + len / 4, { steps: 10 });
  await page.mouse.up();
}

export function elementCount(page: Page) {
  return page.evaluate(() => window.__boardx!.engine!.getScene().elements.length);
}
