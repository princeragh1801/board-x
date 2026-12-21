import { test, expect, devices } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';

// A 4×4 red PNG, standing in for a photo taken on the phone.
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAEAQMAAACTPww9AAAAA1BMVEX/AAAZ4gk3AAAAC0lEQVQI12NgQAcAABIAAeRVjecAAAAASUVORK5CYII=',
  'base64',
);

test('the teacher’s phone changes pages, keeps private notes and sends a photo', async ({
  browser,
}) => {
  const boardCtx = await browser.newContext();
  const board = await boardCtx.newPage();
  await openBoard(board);
  await drawStroke(board, 500, 300); // page 1 has ink, so its preview isn't blank
  await board.getByTestId('add-page').click();
  await board.getByTestId('add-page').click();
  await expect(board.getByTestId('page-counter')).toHaveText(/^3 \/ 3/);

  await board.getByRole('button', { name: 'More tools' }).click();
  await board.getByTestId('tool-search').fill('remote');
  await board.getByTestId('more-panel').getByRole('button', { name: 'Phone remote' }).click();
  const link = (await board.getByTestId('remote-link').textContent())!;
  expect(link).toMatch(/\?remote=[A-Z2-9]{12}$/);

  // The phone (a phone-sized browser with touch) opens the link from the QR code.
  const phoneCtx = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await phoneCtx.newPage();
  await phone.goto(link);
  await expect(phone.getByTestId('remote-board-status')).toHaveText('Board connected');
  await expect(board.getByTestId('remote-status')).toHaveText('Phone connected');
  await board.keyboard.press('Escape');
  await expect(phone.getByTestId('remote-page')).toHaveText('Page 3 of 3');

  // Change pages from the phone
  await phone.getByRole('button', { name: 'Previous' }).tap();
  await expect(board.getByTestId('page-counter')).toHaveText(/^2 \/ 3/);
  await phone.getByRole('button', { name: 'Go to page 1' }).tap();
  await expect(board.getByTestId('page-counter')).toHaveText(/^1 \/ 3/);
  await expect(phone.getByTestId('remote-page')).toHaveText('Page 1 of 3');
  await expect(phone.getByTestId('remote-preview').locator('img')).toBeVisible();

  // And from the board: the phone follows
  await board.getByRole('button', { name: 'Next page' }).click();
  await expect(phone.getByTestId('remote-page')).toHaveText('Page 2 of 3');

  // Private notes stay on the phone (and never reach the students' board)
  await phone.getByTestId('remote-notes').fill('Ask: why do leaves change colour?');
  await phone.waitForTimeout(500);
  await phone.reload();
  await expect(phone.getByTestId('remote-notes')).toHaveValue('Ask: why do leaves change colour?');
  await phone.getByRole('button', { name: 'Next' }).tap();
  await expect(phone.getByTestId('remote-notes')).toHaveValue('');

  // Send a photo: it lands on the page showing on the board
  await expect(board.getByTestId('page-counter')).toHaveText(/^3 \/ 3/);
  const before = await elementCount(board);
  await phone.getByTestId('remote-photo-input').setInputFiles({
    name: 'leaf.png',
    mimeType: 'image/png',
    buffer: PHOTO,
  });
  await expect(phone.getByTestId('remote-photo-status')).toHaveText('Photo sent to the board');
  await expect.poll(() => elementCount(board)).toBe(before + 1);
  const type = await board.evaluate(
    () => window.__boardx!.engine!.getScene().elements.at(-1)!.type,
  );
  expect(type).toBe('image');

  await boardCtx.close();
  await phoneCtx.close();
});
