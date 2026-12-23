import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

const elementTypes = (page: import('@playwright/test').Page) =>
  page.evaluate(() => window.__boardx!.engine!.getScene().elements.map((e) => e.type as string));

test('excalidraw UI is hidden; our toolbar is shown', async ({ page }) => {
  await openBoard(page);
  await expect(page.getByTestId('toolbar')).toBeVisible();
  await expect(page.locator('.App-toolbar')).toBeHidden();
});

test('pick a shape from the toolbar and draw it', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'Shapes' }).click();
  await page
    .getByRole('group', { name: 'Shapes' })
    .getByRole('button', { name: 'Rectangle' })
    .click();
  await drawStroke(page, 640, 300);
  expect(await elementTypes(page)).toEqual(['rectangle']);
});

test('the hand button on the toolbar moves the board without drawing', async ({ page }) => {
  await openBoard(page);
  const viewport = () => page.evaluate(() => window.__boardx!.engine!.getViewportRect());
  const before = await viewport();
  const hand = page.getByTestId('toolbar').getByRole('button', { name: 'Move board' });
  await hand.click();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(700, 400);
  await page.mouse.down();
  await page.mouse.move(500, 300, { steps: 8 });
  await page.mouse.up();
  const after = await viewport();
  expect(after.x).toBeGreaterThan(before.x + 100);
  expect(after.y).toBeGreaterThan(before.y + 50);
  expect(await elementCount(page)).toBe(0);
});

test('undo with the button and Ctrl+Z, redo with Ctrl+Shift+Z', async ({ page }) => {
  await openBoard(page);
  await page.waitForFunction(() => !!window.__boardx?.session);
  await drawStroke(page, 640, 250);
  await drawStroke(page, 640, 450);
  expect(await elementCount(page)).toBe(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => elementCount(page)).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => elementCount(page)).toBe(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => elementCount(page)).toBe(1);
});

test('tool search in More', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('circle');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Circle' }).click();
  await drawStroke(page, 640, 300);
  expect(await elementTypes(page)).toEqual(['ellipse']);
});

test('the toolbar follows the hand and can be dragged', async ({ page }) => {
  await openBoard(page);
  const bar = page.getByTestId('toolbar');
  await drawStroke(page, 1100, 600);
  await expect
    .poll(async () => (await bar.boundingBox())!.x, { timeout: 3000 })
    .toBeGreaterThan(1000);
  await page.waitForTimeout(400); // let the move animation finish
  const box = (await bar.boundingBox())!;
  expect(box.y + box.height / 2).toBeGreaterThan(360); // moved down towards the hand

  const grip = (await page.getByTestId('toolbar-grip').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(400, 100, { steps: 5 });
  await page.mouse.up();
  await expect(bar).toHaveAttribute('data-follow', 'false');
  await expect.poll(async () => (await bar.boundingBox())!.x).toBeLessThan(500);
});
