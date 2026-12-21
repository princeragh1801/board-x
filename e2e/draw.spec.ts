import { test, expect } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

test('you can draw as soon as the board opens', async ({ page }) => {
  await openBoard(page);
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-engine', 'excalidraw');
  await drawStroke(page);
  expect(await elementCount(page)).toBe(1);
  const type = await page.evaluate(
    () => (window.__boardx!.engine!.getScene().elements[0] as { type: string }).type,
  );
  expect(type).toBe('freedraw');
});
