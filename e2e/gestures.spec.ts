import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';
import { cdp, pen, penStroke, touch, touchDrag } from './touch';

test.use({ hasTouch: true });

const zoom = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.excalidraw') as HTMLElement & { __zoom?: number };
    return el ? getComputedStyle(el).getPropertyValue('--zoom') : null;
  });

test('pen writes', async ({ page }) => {
  await openBoard(page);
  const client = await cdp(page);
  await penStroke(client, 500, 300);
  await expect.poll(() => elementCount(page)).toBe(1);
});

test('finger draws until a pen is seen; then one finger selects/moves instead', async ({
  page,
}) => {
  await openBoard(page);
  const client = await cdp(page);
  await touchDrag(client, [{ id: 1, x: 500, y: 200 }], 150, 30);
  await expect.poll(() => elementCount(page)).toBe(1);
  await penStroke(client, 500, 400);
  await expect.poll(() => elementCount(page)).toBe(2);
  // Finger now moves the pen stroke instead of drawing.
  await touchDrag(client, [{ id: 2, x: 560, y: 420 }], 0, 150);
  await page.waitForTimeout(200);
  expect(await elementCount(page)).toBe(2);
  expect(await page.evaluate(() => window.__boardx!.engine!.getTool())).toBe('select');
  // Pen gets the pen back.
  await penStroke(client, 300, 550);
  await expect.poll(() => elementCount(page)).toBe(3);
});

test('two fingers pan and zoom', async ({ page }) => {
  await openBoard(page);
  const client = await cdp(page);
  const before = await page.evaluate(() => window.__boardx!.engine!.getViewportRect());
  await touch(client, 'touchStart', [
    { id: 1, x: 500, y: 300 },
    { id: 2, x: 600, y: 300 },
  ]);
  for (let i = 1; i <= 10; i++) {
    await touch(client, 'touchMove', [
      { id: 1, x: 500 - i * 15, y: 300 },
      { id: 2, x: 600 + i * 15, y: 300 },
    ]);
  }
  await touch(client, 'touchEnd', []);
  const after = await page.evaluate(() => window.__boardx!.engine!.getViewportRect());
  expect(after.width).toBeLessThan(before.width * 0.8); // zoomed in
  expect(await elementCount(page)).toBe(0); // and nothing drawn
  void zoom;
});

test('palm erases', async ({ page }) => {
  await openBoard(page);
  await drawStroke(page, 640, 300);
  await drawStroke(page, 640, 600);
  expect(await elementCount(page)).toBe(2);
  const client = await cdp(page);
  await touchDrag(client, [{ id: 1, x: 520, y: 300, radius: 40 }], 240, 0);
  await expect.poll(() => elementCount(page)).toBe(1);
  // One undo brings the erased stroke back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => elementCount(page)).toBe(2);
});

test('long press opens the context menu without leaving a dot', async ({ page }) => {
  await openBoard(page);
  const client = await cdp(page);
  await touch(client, 'touchStart', [{ id: 1, x: 640, y: 300 }]);
  await expect(page.getByTestId('context-menu')).toBeVisible({ timeout: 2000 });
  await touch(client, 'touchEnd', []);
  await page.waitForTimeout(300);
  expect(await elementCount(page)).toBe(0);
  await page.getByRole('menuitem', { name: 'Add page' }).click();
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
});

test('right-click opens the context menu', async ({ page }) => {
  await openBoard(page);
  await page.mouse.click(640, 300, { button: 'right' });
  await expect(page.getByTestId('context-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('context-menu')).toBeHidden();
});

test('three-finger swipe changes page', async ({ page }) => {
  await openBoard(page);
  await page.getByTestId('add-page').click();
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
  const client = await cdp(page);
  const fingers = [
    { id: 1, x: 700, y: 300 },
    { id: 2, x: 760, y: 300 },
    { id: 3, x: 820, y: 300 },
  ];
  await touchDrag(client, fingers, 250, 0); // swipe right = previous
  await expect(page.getByTestId('page-counter')).toContainText('1 / 2');
  await touchDrag(client, fingers, -250, 0); // swipe left = next
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
});

test('pen double-tap toggles pen and highlighter', async ({ page }) => {
  await openBoard(page);
  const client = await cdp(page);
  for (let i = 0; i < 2; i++) {
    await pen(client, 'mousePressed', 640, 300);
    await pen(client, 'mouseReleased', 640, 300);
  }
  await expect(page.getByTestId('gesture-toast')).toHaveText('Highlighter');
  expect(await page.evaluate(() => window.__boardx!.engine!.getTool())).toBe('highlighter');
  await page.waitForTimeout(200);
  expect(await elementCount(page)).toBe(0); // tap dots removed
});
