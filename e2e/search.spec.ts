import { expect, test, type Page } from '@playwright/test';
import { openBoard } from './helpers';
import { LATIN_FONT, wordRuns } from './handwriting';
import { fakeSpeech } from './speech';

async function openTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

/** Handwrite a word on the board (pen strokes traced from the word's letters) */
async function writeWord(page: Page, word: string) {
  const runs = await wordRuns(page, word, LATIN_FONT);
  await page.evaluate((runs) => {
    const engine = window.__boardx!.engine!;
    const view = engine.getViewportRect();
    const ox = view.x + 200;
    const oy = view.y + 150;
    engine.addItems(
      runs.map((r) => ({
        kind: 'ink' as const,
        points: [
          { x: ox + r.x1, y: oy + r.y },
          { x: ox + r.x2, y: oy + r.y },
        ],
        color: '#1b1f24',
        width: 2 as const,
      })),
    );
  }, runs);
}

/** Speak once the recording is listening */
async function say(page: Page, text: string) {
  await expect
    .poll(() =>
      page.evaluate((t) => (window as unknown as { __say: (t: string) => boolean }).__say(t), text),
    )
    .toBe(true);
}

test('search finds a phrase spoken and a word written in a past lesson, and on the board', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await fakeSpeech(page);
  await openBoard(page);

  // A lesson: the teacher talks about photosynthesis and writes HELLO on the board
  await openTool(page, 'record', 'Record lesson');
  await expect(page.getByTestId('recording')).toBeVisible();
  await page.waitForTimeout(4000);
  await say(page, 'Today we learn how plants use photosynthesis to make food');
  await writeWord(page, 'HELLO');
  await page.waitForTimeout(1500);
  await page.getByTestId('recording-stop').click();
  await expect(page.getByRole('status').filter({ hasText: /saved/i })).toBeVisible();

  await openTool(page, 'search', 'Search lessons');
  const dialog = page.getByTestId('search');
  await expect(dialog.getByTestId('search-status')).toHaveAttribute('data-status', 'ready', {
    timeout: 60_000,
  });

  // Spoken: a slightly misspelt search still finds it, and opens the replay at that moment
  await dialog.getByTestId('search-input').fill('photosynthesis');
  const spoken = dialog.locator('[data-testid="search-result"][data-kind="spoken"]');
  await expect(spoken).toHaveCount(1);
  await expect(spoken).toContainText('Said at 0:0');
  await expect(spoken.locator('mark')).toHaveText('photosynthesis');
  await dialog.getByTestId('search-input').fill('photosynthesys');
  await expect(spoken).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('spoken.png') });
  await spoken.click();
  await expect(page.getByTestId('replay')).toBeVisible();
  await expect(page.getByTestId('search')).toBeHidden();
  const at = Number(await page.getByTestId('replay').getAttribute('data-time'));
  expect(at).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Close the replay' }).click();

  // Written: read from the handwriting, in the lesson and on the board itself
  await openTool(page, 'search', 'Search lessons');
  await expect(dialog.getByTestId('search-status')).toHaveAttribute('data-status', 'ready', {
    timeout: 60_000,
  });
  await dialog.getByTestId('search-input').fill('hello');
  const written = dialog.locator('[data-testid="search-result"][data-kind="written"]');
  await expect(written).toHaveCount(2);
  await expect(written.nth(0)).toHaveAttribute('data-source', 'board');
  await expect(written.nth(0)).toContainText('This board · page 1');
  await expect(written.nth(1)).toContainText('Written on page 1');
  await page.screenshot({ path: testInfo.outputPath('written.png') });
  await written.nth(1).click();
  await expect(page.getByTestId('replay')).toBeVisible();
  // At the moment the page was finished, the writing is there
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__boardx!.engine!.getScene().elements.filter((e) => e.type === 'freedraw').length,
      ),
    )
    .toBeGreaterThan(3);

  // Words that weren't said or written aren't found
  await page.getByRole('button', { name: 'Close the replay' }).click();
  await openTool(page, 'search', 'Search lessons');
  await dialog.getByTestId('search-input').fill('volcano');
  await expect(dialog.getByTestId('search-none')).toBeVisible();
});
