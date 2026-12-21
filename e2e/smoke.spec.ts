import { test, expect } from '@playwright/test';

test('app opens to the board', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('board-root')).toBeVisible();
});
