import type { Page } from '@playwright/test';

export async function openBoard(page: Page, path = '/') {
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
