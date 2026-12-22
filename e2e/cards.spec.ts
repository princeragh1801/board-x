import { test, expect, chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { openBoard } from './helpers';
import { classOf, renderClassPhoto } from '../src/test/answerCardPhoto';
import { encodeGrayPng } from '../src/test/png';

test('answer cards: print a class set, then a photo of 30 cards counts 30 answers', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openBoard(page);

  // Print: numbered cards download as one PDF
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('cards');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Print answer cards' }).click();
  await page.getByRole('spinbutton', { name: 'How many cards' }).fill('30');
  const download = page.waitForEvent('download');
  await page.getByTestId('print-cards-download').click();
  expect((await download).suggestedFilename()).toBe('BoardX answer cards.pdf');
  await page.keyboard.press('Escape');

  // Ask a 4-choice question, offline (no live board needed)
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('quiz');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Quiz and poll' }).click();
  await page.getByTestId('quiz-question').fill('Which planet is closest to the Sun?');
  for (const [i, text] of ['Venus', 'Mercury', 'Mars', 'Earth'].entries()) {
    await page.getByRole('textbox', { name: `Choice ${'ABCD'[i]}` }).fill(text);
  }
  await page.getByRole('radio', { name: 'B is the right answer' }).click();
  await page.getByTestId('quiz-start').click();
  const card = page.getByTestId('activity-card');
  await card.getByRole('button', { name: 'Scan answer cards' }).click();

  // A photo of the class holding 30 cards (camera not needed)
  const cards = classOf(30);
  const photo = encodeGrayPng(renderClassPhoto(cards, { seed: 11 }));
  const scanner = page.getByTestId('card-scanner');
  await scanner.getByTestId('scan-photo-input').setInputFiles({
    name: 'class.png',
    mimeType: 'image/png',
    buffer: Buffer.from(photo),
  });
  await expect(scanner.getByTestId('scan-count')).toHaveText('30 of 30 cards read', {
    timeout: 15_000,
  });
  await expect(scanner.locator('[data-testid="scan-chip"][data-done="true"]')).toHaveCount(30);
  await page.keyboard.press('Escape');

  await expect(card.getByTestId('answered-count')).toContainText('30 answered');
  await card.getByRole('button', { name: 'Show results' }).click();
  const expected = [0, 1, 2, 3].map((a) => cards.filter((c) => c.answer === a).length);
  const bars = card.getByTestId('result-bars').locator('li');
  for (const [i, n] of expected.entries())
    await expect(bars.nth(i)).toHaveAttribute('data-count', String(n));
});

test('answer cards: the camera reads cards live (detection runs in a worker)', async ({
  baseURL,
}, testInfo) => {
  test.setTimeout(60_000);
  // Chrome's fake camera plays a Y4M file: one frame of the class photo, repeated
  const img = renderClassPhoto(classOf(30), { seed: 11 });
  const { width, height } = img;
  const chroma = Buffer.alloc((width / 2) * (height / 2) * 2, 128);
  const video = testInfo.outputPath('class.y4m');
  mkdirSync(dirname(video), { recursive: true });
  writeFileSync(
    video,
    Buffer.concat([
      Buffer.from(`YUV4MPEG2 W${width} H${height} F5:1 Ip A1:1 C420jpeg\n`),
      Buffer.from('FRAME\n'),
      Buffer.from(img.data),
      chroma,
    ]),
  );
  const browser = await chromium.launch({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${video}`,
    ],
  });
  try {
    const context = await browser.newContext({ baseURL });
    await context.grantPermissions(['camera']);
    const page = await context.newPage();
    await openBoard(page);
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('tool-search').fill('quiz');
    await page.getByTestId('more-panel').getByRole('button', { name: 'Quiz and poll' }).click();
    await page.getByRole('radio', { name: 'Poll' }).click();
    await page.getByTestId('quiz-question').fill('Favourite season?');
    for (const [i, text] of ['Summer', 'Monsoon', 'Winter', 'Spring'].entries()) {
      await page.getByRole('textbox', { name: `Choice ${'ABCD'[i]}` }).fill(text);
    }
    await page.getByTestId('quiz-start').click();
    // The scan tool opens the scanner for the running question
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('tool-search').fill('scan');
    await page.getByTestId('more-panel').getByRole('button', { name: 'Scan answer cards' }).click();
    const scanner = page.getByTestId('card-scanner');
    await expect(scanner.getByTestId('scan-count')).toHaveText('30 of 30 cards read', {
      timeout: 20_000,
    });
    await page.screenshot({ path: testInfo.outputPath('scanner.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('activity-card').getByTestId('answered-count')).toContainText(
      '30 answered',
    );
  } finally {
    await browser.close();
  }
});
