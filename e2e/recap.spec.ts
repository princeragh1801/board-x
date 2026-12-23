import { test, expect } from '@playwright/test';
import { openBoard } from './helpers';

test('recap for parents: topics come from the board; the message opens in WhatsApp or is copied', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openBoard(page);
  await page.waitForFunction(() => !!window.__boardx?.session);
  // The board applies new text on its next frame: let each page settle before the next
  const write = (texts: string[]) =>
    page.evaluate(async (list) => {
      const { engine } = window.__boardx!;
      list.forEach((text, i) => engine!.addText({ text, x: 100, y: 40 + i * 50 }));
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
    }, texts);
  await write(['Photosynthesis', 'Plants make food from sunlight']);
  await page.evaluate(() => window.__boardx!.session!.addPage());
  await expect(page.getByTestId('page-counter')).toHaveText(/^2 \/ 2/);
  await write(['Parts of a leaf']);

  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('parents');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Recap for parents' }).click();
  const dialog = page.getByTestId('recap');
  await expect(dialog.getByTestId('recap-topics')).toHaveValue('Photosynthesis\nParts of a leaf');
  await dialog.getByTestId('recap-class').fill('7B');
  await dialog.getByTestId('recap-homework').fill('Draw a leaf and label it');

  const message = dialog.getByTestId('recap-message');
  await expect(message).toContainText('7B: today in class');
  await expect(message).toContainText('• Parts of a leaf');
  await expect(message).toContainText('Homework:\nDraw a leaf and label it');
  const text = (await message.textContent())!;
  const href = (await dialog.getByTestId('recap-whatsapp').getAttribute('href'))!;
  expect(href.startsWith('https://wa.me/?text=')).toBe(true);
  expect(decodeURIComponent(href.slice('https://wa.me/?text='.length))).toBe(text);

  await dialog.getByTestId('recap-copy').click();
  await expect(page.getByTestId('notice')).toHaveText(/Message copied/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);

  await dialog.getByTestId('recap-qr-toggle').click();
  await expect(dialog.getByTestId('join-qr')).toHaveAttribute('data-text', href);

  // The class name is remembered next time
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('parents');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Recap for parents' }).click();
  await expect(page.getByTestId('recap-class')).toHaveValue('7B');
});
