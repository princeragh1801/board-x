import { test, expect, type Page } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

async function openBusiness(page: Page) {
  await page.addInitScript(() => {
    const key = 'boardx.settings';
    const s = JSON.parse(localStorage.getItem(key) ?? '{}');
    localStorage.setItem(key, JSON.stringify({ ...s, mode: 'business' }));
  });
  await openBoard(page);
}

const texts = (page: Page) =>
  page.evaluate(() =>
    (window.__boardx!.engine!.getScene().elements as unknown as { type: string; text?: string }[])
      .filter((e) => e.type === 'text')
      .map((e) => e.text),
  );

/** Centre of a sticky note on screen, by its text */
async function noteCentre(page: Page, text: string) {
  return page.evaluate((words) => {
    const engine = window.__boardx!.engine!;
    const note = engine.itemsWithRole('sticky').find((n) => n.text === words)!;
    return engine.sceneToClient(
      note.rect.x + note.rect.width / 2,
      note.rect.y + note.rect.height / 2,
    );
  }, text);
}

test('business: a template loads from the start screen, then notes and dot voting', async ({
  page,
}, testInfo) => {
  await openBusiness(page);
  const start = page.getByTestId('template-start');
  await expect(start).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('start.png') });
  await start.getByTestId('template-kanban').click();
  await expect(start).toHaveCount(0);
  await expect
    .poll(() => texts(page))
    .toEqual(expect.arrayContaining(['Kanban board', 'To do', 'Doing', 'Done']));
  // Template frames are locked: drawing over them doesn't move them
  await expect.poll(() => elementCount(page)).toBeGreaterThan(5);

  // Sticky notes from the toolbar, typed one after another
  await page
    .getByTestId('toolbar')
    .getByRole('button', { name: /^Sticky note/ })
    .click();
  const box = page.getByTestId('sticky-text');
  for (const idea of ['Ship the app', 'Fix the bugs', 'Hire a designer']) {
    await box.fill(idea);
    await box.press('Enter');
  }
  await expect(page.getByTestId('sticky-composer')).toContainText('3 notes added');
  await box.press('Escape');
  await expect
    .poll(() => page.evaluate(() => window.__boardx!.engine!.itemsWithRole('sticky').length))
    .toBe(3);
  await page.screenshot({ path: testInfo.outputPath('kanban.png') });

  // Dot voting: person 1 puts 2 dots on "Fix the bugs" and 1 on "Ship the app"; person 2 one more on "Fix"
  await page
    .getByTestId('toolbar')
    .getByRole('button', { name: /^Dot voting/ })
    .click();
  const fix = await noteCentre(page, 'Fix the bugs');
  const ship = await noteCentre(page, 'Ship the app');
  await page.mouse.click(fix.x - 30, fix.y);
  await page.mouse.click(fix.x + 30, fix.y);
  await page.mouse.click(ship.x, ship.y);
  await expect(page.getByTestId('voting-status')).toContainText('all dots used');
  await page.getByTestId('voting-next').click();
  await page.mouse.click(fix.x, fix.y + 30);
  await page.getByTestId('voting-results').click();
  const rows = page.getByTestId('vote-result');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Fix the bugs');
  await expect(rows.nth(0)).toHaveAttribute('data-votes', '3');
  await expect(rows.nth(1)).toContainText('Ship the app');
  await page.screenshot({ path: testInfo.outputPath('votes.png') });
});

test('business: the start screen goes away when you start writing, and templates go on a new page when needed', async ({
  page,
}, testInfo) => {
  await openBusiness(page);
  await expect(page.getByTestId('template-start')).toBeVisible();
  await drawStroke(page, 1100, 300);
  await expect(page.getByTestId('template-start')).toHaveCount(0);
  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.session);
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('template-start')).toHaveCount(0);

  await page
    .getByTestId('toolbar')
    .getByRole('button', { name: /^Templates/ })
    .click();
  await page.getByTestId('templates').getByTestId('template-swot').click();
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
  await expect.poll(() => texts(page)).toEqual(expect.arrayContaining(['Strengths', 'Threats']));
  await page.screenshot({ path: testInfo.outputPath('swot.png') });
  // One undo removes the new page
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('page-counter')).toContainText('1 / 1');
});
