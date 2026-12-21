import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

async function openReady(page: import('@playwright/test').Page) {
  await openBoard(page);
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
}

test('drawings survive a reload', async ({ page }) => {
  await openReady(page);
  await drawStroke(page);
  await drawStroke(page, 640, 500);
  expect(await elementCount(page)).toBe(2);
  await page.waitForTimeout(600); // auto-save delay
  await page.reload();
  await openReady(page);
  await expect.poll(() => elementCount(page)).toBe(2);
});

test('drawing works and is saved with the network off', async ({ page, context }) => {
  await openReady(page);
  await context.setOffline(true);
  await drawStroke(page);
  expect(await elementCount(page)).toBe(1);
  await page.waitForTimeout(600);
  await context.setOffline(false);
  await page.reload();
  await openReady(page);
  await expect.poll(() => elementCount(page)).toBe(1);
});
