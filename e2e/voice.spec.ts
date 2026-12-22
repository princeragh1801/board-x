import { expect, test, type Page } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';
import { fakeSpeech } from './speech';

/** Say a phrase; unless it closes the bar, check the bar shows what it heard */
const say = async (page: Page, text: string, { closes = false } = {}) => {
  const said = await page.evaluate(
    (t) => (window as unknown as { __say: (t: string) => boolean }).__say(t),
    text,
  );
  expect(said).toBe(true);
  if (!closes) await expect(page.getByTestId('voice-heard')).toContainText(text);
};

async function turnOnVoice(page: Page, name: string) {
  await page.getByRole('button', { name: /More tools|और टूल/ }).click();
  await page.getByTestId('tool-search').fill('voice');
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

test('voice: 14 commands in English run the board hands-free', async ({ page }, testInfo) => {
  await fakeSpeech(page);
  await openBoard(page);
  await turnOnVoice(page, 'Voice commands');
  const bar = page.getByTestId('voice');
  await expect(bar.getByTestId('voice-status')).toHaveText('Listening · on this device');
  await page.screenshot({ path: testInfo.outputPath('listening.png') });

  const counter = page.getByTestId('page-counter');
  await say(page, 'new page');
  await expect(counter).toContainText('2 / 2');
  await say(page, 'previous page');
  await expect(counter).toContainText('1 / 2');
  await say(page, 'next page');
  await expect(counter).toContainText('2 / 2');

  await say(page, 'start a 2 minute timer');
  const timer = page.getByTestId('widget-timer');
  await expect(timer.getByRole('timer')).toHaveText(/^(2:00|1:5\d)$/);
  await expect(timer.getByRole('button', { name: 'Pause' })).toBeVisible();
  await say(page, 'start the stopwatch');
  await expect(page.getByTestId('widget-stopwatch')).toBeVisible();
  await say(page, 'pick a name');
  await expect(page.getByTestId('widget-name-picker')).toBeVisible();
  await say(page, 'roll the dice');
  await expect(page.getByTestId('widget-dice')).toBeVisible();
  await say(page, 'spin the wheel');
  await expect(page.getByTestId('widget-spinner')).toBeVisible();
  for (const id of ['timer', 'stopwatch', 'name-picker', 'dice', 'spinner'])
    await page.getByTestId(`widget-${id}-close`).click();

  const toolbar = page.getByTestId('toolbar');
  await say(page, 'eraser');
  await expect(toolbar.locator('[data-tool="eraser"]')).toHaveAttribute('aria-pressed', 'true');
  await say(page, 'pen');
  await expect(toolbar.locator('[data-tool="pen"]')).toHaveAttribute('aria-pressed', 'true');
  await drawStroke(page, 640, 360);
  await expect.poll(() => elementCount(page)).toBe(1);
  await say(page, 'undo');
  await expect.poll(() => elementCount(page)).toBe(0);
  await say(page, 'redo');
  await expect.poll(() => elementCount(page)).toBe(1);
  await say(page, 'spotlight');
  await expect(page.getByTestId('spotlight')).toBeVisible();

  // Not a command: nothing happens, and the bar says so
  await say(page, 'photosynthesis needs sunlight');
  await expect(page.getByTestId('voice-heard')).toHaveAttribute('data-ok', 'false');
  await expect(counter).toContainText('2 / 2');

  await say(page, 'stop listening', { closes: true });
  await expect(bar).toHaveCount(0);
});

test('voice: Hindi commands, including English words said in Hindi', async ({ page }) => {
  await fakeSpeech(page);
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('boardx.settings') ?? '{}');
    localStorage.setItem('boardx.settings', JSON.stringify({ ...s, language: 'hi' }));
  });
  await openBoard(page);
  await turnOnVoice(page, 'आवाज़ से आदेश');
  await expect(page.getByTestId('voice-status')).toContainText('सुन रहा है');
  const lang = await page.evaluate(
    () => (window as unknown as { __rec: { lang: string } }).__rec.lang,
  );
  expect(lang).toBe('hi-IN');
  const counter = page.getByTestId('page-counter');
  await say(page, 'नया पेज');
  await expect(counter).toContainText('2 / 2');
  await say(page, 'पिछला पेज');
  await expect(counter).toContainText('1 / 2');
  await say(page, 'नेक्स्ट पेज');
  await expect(counter).toContainText('2 / 2');
  await say(page, 'तीन मिनट का टाइमर');
  await expect(page.getByTestId('widget-timer').getByRole('timer')).toHaveText(/^(3:00|2:5\d)$/);
  await say(page, 'नाम चुनो');
  await expect(page.getByTestId('widget-name-picker')).toBeVisible();
  await say(page, 'सुनना बंद करो', { closes: true });
  await expect(page.getByTestId('voice')).toHaveCount(0);
});
