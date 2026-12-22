import { expect, test, type Page } from '@playwright/test';
import { openBoard } from './helpers';

async function openPoints(page: Page) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('house points');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Class points' }).click();
  const widget = page.getByTestId('widget-class-progress');
  await expect(widget).toBeVisible();
  return widget;
}

const housePoints = (widget: ReturnType<Page['getByTestId']>) =>
  widget.getByTestId('house-points').allTextContents();

test('class points persist across sessions and boards', async ({ page, context }, testInfo) => {
  await openBoard(page);
  let widget = await openPoints(page);
  // First use: the class list editor (shared with the name picker)
  await widget.getByTestId('class-list-name').fill('Class 5B');
  await widget.getByTestId('class-list-names').fill('Asha\nRavi\nMeera\nKabir');
  await widget.getByRole('button', { name: 'Save list' }).click();

  await widget.getByRole('button', { name: 'Give Blue a point' }).click();
  await widget.getByRole('button', { name: 'Give Blue a point' }).click();
  await widget.getByRole('button', { name: 'Give Green a point' }).click();
  await expect.poll(() => housePoints(widget)).toEqual(['0', '2', '1', '0']);
  await expect(widget.getByTestId('progress-status')).toHaveText('+1 for Green');
  await widget.getByRole('button', { name: 'Undo last point' }).click();
  await expect.poll(() => housePoints(widget)).toEqual(['0', '2', '0', '0']);
  await page.screenshot({ path: testInfo.outputPath('houses.png') });

  await widget.getByRole('radio', { name: 'Students' }).click();
  await widget.getByRole('button', { name: 'Sort into houses' }).click();
  await widget.getByRole('button', { name: 'Give Asha a point' }).click();
  await widget.getByRole('button', { name: 'Give Asha a point' }).click();
  const asha = widget.locator('[data-testid="student"][data-name="Asha"]');
  await expect(asha.getByTestId('student-points')).toHaveText('2');
  await page.screenshot({ path: testInfo.outputPath('students.png') });

  // Next lesson: reload the app. The points are still there.
  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.session);
  widget = await openPoints(page);
  await widget.getByRole('radio', { name: 'Students' }).click();
  await expect(asha.getByTestId('student-points')).toHaveText('2');
  await widget.getByRole('radio', { name: 'Leaderboard' }).click();
  await expect(widget.getByTestId('leader-student').first()).toContainText('Asha');
  const total = (
    await widget
      .getByTestId('leader-house')
      .evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.points)))
  ).reduce((a, b) => a + b, 0);
  expect(total).toBe(4);
  await page.screenshot({ path: testInfo.outputPath('leaderboard.png') });

  // Another board in a new tab (another lesson) sees the same class points
  const other = await context.newPage();
  await other.goto('/');
  await other.waitForFunction(() => !!window.__boardx?.session);
  const w2 = await openPoints(other);
  // Blue's 2 plus Asha's 2 for her house (whichever house the sort put her in)
  await expect.poll(async () => (await housePoints(w2)).reduce((a, b) => a + Number(b), 0)).toBe(4);
  await w2.getByRole('radio', { name: 'Students' }).click();
  await expect(
    w2.locator('[data-testid="student"][data-name="Asha"]').getByTestId('student-points'),
  ).toHaveText('2');
});
