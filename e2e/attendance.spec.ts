import { test, expect } from '@playwright/test';
import { openBoard } from './helpers';
import { classOf, renderClassPhoto } from '../src/test/answerCardPhoto';
import { encodeGrayPng } from '../src/test/png';

test('attendance: a photo of the class holding cards marks who is here; fix one, save, register', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('attendance');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Take attendance' }).click();

  // 30 in the class; cards 4, 17 and 25 are not held up (any answer side counts)
  const missing = [4, 17, 25];
  const cards = classOf(30).filter((c) => !missing.includes(c.id));
  const scanner = page.getByTestId('card-scanner');
  await expect(scanner.getByRole('heading')).toHaveText('Attendance: hold up your cards');
  await scanner.getByTestId('scan-photo-input').setInputFiles({
    name: 'class.png',
    mimeType: 'image/png',
    buffer: Buffer.from(encodeGrayPng(renderClassPhoto(cards, { seed: 5 }))),
  });
  await expect(scanner.getByTestId('scan-count')).toHaveText('27 of 30 cards read', {
    timeout: 15_000,
  });
  await page.keyboard.press('Escape');

  const dialog = page.getByTestId('attendance');
  await expect(dialog.getByTestId('attendance-summary')).toHaveText('27 present · 3 absent');
  await expect(dialog.getByTestId('attendance-absent')).toHaveText(
    'Absent: Card 4, Card 17, Card 25',
  );
  // Card 17 came without the card: one tap
  await dialog.getByRole('checkbox', { name: 'Card 17', exact: true }).check();
  await expect(dialog.getByTestId('attendance-summary')).toHaveText('28 present · 2 absent');
  await dialog.getByTestId('attendance-save').click();
  await expect(dialog.getByTestId('attendance-saved')).toBeVisible();

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download this month’s register' }).click();
  expect((await download).suggestedFilename()).toMatch(/^BoardX attendance \d{4}-\d{2}\.csv$/);

  // Reopening today shows the saved list
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('attendance');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Take attendance' }).click();
  await expect(page.getByTestId('attendance-summary')).toHaveText('28 present · 2 absent');
});
