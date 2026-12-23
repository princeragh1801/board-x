import { expect, test, type Page } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

const toolbarTools = (page: Page) =>
  page
    .getByTestId('toolbar')
    .locator('[data-tool]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-tool')));

test('first launch: pick a mode and language, then write, erase and add a page', async ({
  page,
}) => {
  await openBoard(page, '/', { firstLaunch: true });
  const guide = page.getByTestId('onboarding');
  await expect(guide).toHaveAttribute('data-step', 'mode');

  // The pen is ready from the first second, even while the guide is showing.
  await drawStroke(page, 640, 560);
  expect(await elementCount(page)).toBe(1);

  await guide.getByRole('radio', { name: /Business/ }).click();
  await expect(guide).toHaveAttribute('data-step', 'language');
  await guide.getByRole('radio', { name: 'English' }).click();

  await expect(guide).toHaveAttribute('data-step', 'write');
  await drawStroke(page, 640, 450);
  await expect(guide).toHaveAttribute('data-step', 'erase', { timeout: 3000 });

  await page.getByTestId('toolbar').locator('[data-tool="eraser"]').click();
  await page.mouse.move(540, 425);
  await page.mouse.down();
  await page.mouse.move(740, 475, { steps: 12 });
  await page.mouse.up();
  await expect(guide).toHaveAttribute('data-step', 'page', { timeout: 3000 });

  await page.getByRole('button', { name: 'Add page' }).click();
  await expect(guide).toHaveAttribute('data-step', 'done', { timeout: 3000 });
  await guide.getByRole('button', { name: 'Start using the board' }).click();
  await expect(guide).toHaveCount(0);

  // Business tools are on the toolbar, and the guide doesn't come back after a reload.
  expect(await toolbarTools(page)).toContain('import');
  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.session);
  await expect(page.getByTestId('toolbar')).toBeVisible();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  expect(await toolbarTools(page)).toContain('import');
});

test('switching modes changes the default tools', async ({ page }) => {
  await openBoard(page);
  const school = await toolbarTools(page);
  expect(school).toEqual(expect.arrayContaining(['pen', 'timer', 'spinner', 'name-picker']));

  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('mode');
  await page.getByRole('button', { name: 'Change mode' }).click();
  const dialog = page.getByTestId('mode-dialog');
  await dialog.getByRole('radio', { name: /College/ }).click();
  await expect(dialog).toHaveCount(0);

  const college = await toolbarTools(page);
  expect(college).toEqual(expect.arrayContaining(['pen', 'import', 'equation']));
  expect(college).not.toContain('name-picker');
  // At most 8 mode tools, plus the fixed controls: move board, undo, redo and More.
  const fixed: (string | null)[] = ['hand', 'undo', 'redo', 'more'];
  expect(college).toEqual(expect.arrayContaining(fixed));
  expect(college.filter((id) => !fixed.includes(id)).length).toBeLessThanOrEqual(8);

  // A mode tool that opens a panel works straight from the toolbar.
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('mode');
  await page.getByRole('button', { name: 'Change mode' }).click();
  await page
    .getByTestId('mode-dialog')
    .getByRole('radio', { name: /School/ })
    .click();
  await page.getByTestId('toolbar').locator('[data-tool="timer"]').click();
  await expect(page.getByTestId('widget-timer')).toBeVisible();
});

test('the guide can be skipped in one tap', async ({ page }) => {
  await openBoard(page, '/', { firstLaunch: true });
  await page.getByTestId('onboarding').getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
});
