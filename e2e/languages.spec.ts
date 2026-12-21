import { expect, test } from '@playwright/test';
import { openBoard } from './helpers';

test('switch the UI to Hindi from More; it stays after a reload and uses the Indic font', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('language');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Language' }).click();
  await page.getByTestId('language-dialog').getByRole('radio', { name: 'हिन्दी' }).click();

  await expect(page.getByRole('button', { name: 'और टूल' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'पेज जोड़ें' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('hi');

  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.session);
  await expect(page.getByRole('button', { name: 'और टूल' })).toBeVisible();

  // Search works with the translated names too.
  await page.getByRole('button', { name: 'और टूल' }).click();
  await page.getByTestId('tool-search').fill('टाइमर');
  await expect(page.getByTestId('more-panel').getByRole('button', { name: 'टाइमर' })).toBeVisible();

  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.load('16px "Noto Sans Devanagari"', 'हिन्दी');
    return document.fonts.check('16px "Noto Sans Devanagari"', 'हिन्दी');
  });
  expect(fontLoaded).toBe(true);
});

for (const [code, more] of [
  ['mr', 'आणखी साधने'],
  ['ta', 'மேலும் கருவிகள்'],
  ['bn', 'আরও টুল'],
] as const) {
  test(`the first-launch language step can pick ${code}`, async ({ page }) => {
    await openBoard(page, '/', { firstLaunch: true });
    const guide = page.getByTestId('onboarding');
    await guide.getByRole('radio', { name: /School/ }).click();
    await guide.locator(`[data-lang="${code}"]`).click();
    await expect(page.getByRole('button', { name: more })).toBeVisible();
  });
}
