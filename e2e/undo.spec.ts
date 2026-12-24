import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

test('100 undo steps work (and redo them)', async ({ page }) => {
  await openBoard(page);
  // One insert per frame, like separate user actions.
  await page.evaluate(async () => {
    const { engine } = window.__boardx!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 105; i++) {
      engine!.addText({ text: `step ${i}`, x: 40, y: 20 + (i % 30) * 22 });
      await frame();
    }
  });
  await expect.poll(() => elementCount(page)).toBe(105);
  await page.waitForFunction(() => window.__boardx!.session!.history.undoDepth === 100);
  for (let i = 0; i < 100; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => elementCount(page)).toBe(5);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  for (let i = 0; i < 100; i++) await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => elementCount(page)).toBe(105);
});

test('undo works across pages and brings back a deleted page', async ({ page }) => {
  await openBoard(page);
  await drawStroke(page, 640, 300);
  await page.getByTestId('add-page').click();
  await drawStroke(page, 640, 300);
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');

  // Delete page 1 from the strip, then get it back from "Recently deleted".
  await page.getByTestId('toggle-pages').click();
  await page.getByRole('button', { name: 'Page 1 actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await expect(page.getByTestId('page-counter')).toContainText('1 / 1');
  await page.getByTestId('recently-deleted').click();
  await page.getByTestId('deleted-pages').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('page-counter')).toContainText('1 / 2');
  await expect.poll(() => elementCount(page)).toBe(1);

  // Undo the restore, undo the delete: page 1 is back again via undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('page-counter')).toContainText('/ 1');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('page-counter')).toContainText('1 / 2');
});

test('delete all other pages keeps the chosen page; one undo brings the rest back', async ({
  page,
}) => {
  await openBoard(page);
  await drawStroke(page, 640, 300);
  await page.getByTestId('add-page').click();
  await page.getByTestId('add-page').click();
  await drawStroke(page, 640, 300);
  await expect(page.getByTestId('page-counter')).toContainText('3 / 3');

  await page.getByTestId('toggle-pages').click();
  await page.getByRole('button', { name: 'Page 2 actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete all other pages' }).click();
  await expect(page.getByTestId('page-counter')).toContainText('1 / 1');
  await expect.poll(() => elementCount(page)).toBe(0); // page 2 was the blank one
  // The pages with drawings can also be recovered from "Recently deleted"
  await expect(page.getByTestId('recently-deleted')).toContainText('Recently deleted (2)');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('page-counter')).toContainText('/ 3');

  // Or later, from "Recently deleted": Restore all
  await page.getByRole('button', { name: 'Page 2 actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete all other pages' }).click();
  await expect(page.getByTestId('page-counter')).toContainText('1 / 1');
  await page.getByTestId('recently-deleted').click();
  await page.getByRole('button', { name: 'Restore all (2)' }).click();
  await expect(page.getByTestId('page-counter')).toContainText('2 / 3');
});
