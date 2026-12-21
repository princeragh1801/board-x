import { expect, test, type Page } from '@playwright/test';
import { elementCount, openBoard } from './helpers';

async function openTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

test('a teacher finds the timer by typing "timer" and runs it', async ({ page }) => {
  await openBoard(page);
  await openTool(page, 'timer', 'Timer');
  const widget = page.getByTestId('widget-timer');
  await expect(widget).toBeVisible();
  await widget.getByRole('button', { name: '1 min' }).click();
  await widget.getByRole('button', { name: 'Start' }).click();
  await expect(widget.getByRole('timer')).toHaveText('0:59', { timeout: 3000 });
  await widget.getByRole('button', { name: 'Pause' }).click();

  // Big targets: every button in the widget is at least 48 px.
  for (const box of await widget
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
  }

  // Drag by the title bar; the board underneath doesn't get a stroke.
  const before = await elementCount(page);
  const head = widget.locator('.bx-widget__grip');
  const b = (await head.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 240, b.y + 200, { steps: 8 });
  await page.mouse.up();
  const after = (await head.boundingBox())!;
  expect(after.x - b.x).toBeGreaterThan(150);
  expect(await elementCount(page)).toBe(before);

  await widget.getByTestId('widget-timer-close').click();
  await expect(widget).toHaveCount(0);
});

test('class lists for the name picker are saved offline', async ({ page }) => {
  await openBoard(page);
  await openTool(page, 'name', 'Name picker');
  const picker = page.getByTestId('widget-name-picker');
  await picker.getByTestId('class-list-name').fill('Class 5B');
  await picker.getByTestId('class-list-names').fill('Asha\nRavi\nMeera\nKabir');
  await picker.getByRole('button', { name: 'Save list' }).click();
  await picker.getByRole('button', { name: 'Pick a name' }).click();
  await expect(picker.getByTestId('picked-name')).toHaveText(/Asha|Ravi|Meera|Kabir/);

  // Stored on the device (IndexedDB), not on a server: it is there after a reload. (Loading the app
  // itself offline needs the service worker from T16.)
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(dbs).toContain('boardx-class-lists');
  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.session);
  await openTool(page, 'picker', 'Name picker');
  const again = page.getByTestId('widget-name-picker');
  await expect(again.getByTestId('class-list-select')).toContainText('Class 5B (4 names)');

  // The same list feeds the group maker.
  await openTool(page, 'groups', 'Group maker');
  const groups = page.getByTestId('widget-group-maker');
  await groups.getByRole('button', { name: 'Make groups' }).click();
  await expect(groups.getByTestId('groups').locator('li')).toHaveCount(4);
});

test('spinner and dice give a result', async ({ page }) => {
  await openBoard(page);
  await openTool(page, 'dice', 'Dice');
  const dice = page.getByTestId('widget-dice');
  await dice.getByRole('button', { name: '2', exact: true }).click();
  await dice.getByRole('button', { name: 'Roll' }).click();
  await expect(dice.getByTestId('dice-total')).toHaveText(/Total: (\d|1[0-2])$/);

  await openTool(page, 'wheel', 'Spinner');
  const spinner = page.getByTestId('widget-spinner');
  await spinner.getByRole('button', { name: 'Spin', exact: true }).click();
  await expect(spinner.getByTestId('spinner-result')).toHaveText(/^[1-6]$/, { timeout: 5000 });

  await openTool(page, 'stopwatch', 'Stopwatch');
  const sw = page.getByTestId('widget-stopwatch');
  await sw.getByRole('button', { name: 'Start' }).click();
  await expect(sw.getByTestId('stopwatch-time')).not.toHaveText('0:00.0');
});
