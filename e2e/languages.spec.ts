import { expect, test } from '@playwright/test';
import { openBoard } from './helpers';

test('switch the UI to Hindi from More; it stays after a reload and uses the Indic font', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('language');
  await page
    .getByTestId('more-panel')
    .getByRole('button', { name: 'Language', exact: true })
    .click();
  await page
    .getByTestId('language-dialog')
    .getByRole('radiogroup', { name: 'Choose your language' })
    .getByRole('radio', { name: 'हिन्दी' })
    .click();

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

async function openLanguages(page: import('@playwright/test').Page, more = 'More tools') {
  await page.getByRole('button', { name: more }).click();
  await page.getByTestId('tool-search').fill('language');
  await page.getByTestId('more-panel').locator('[data-more-tool="language"]').click();
}

test('all 22 Indian languages: Gujarati loads when chosen and stays after a reload', async ({
  page,
}, testInfo) => {
  const gu = (await import('../src/i18n/locales/gu')).default;
  await openBoard(page);
  await openLanguages(page);
  const dialog = page.getByTestId('language-dialog');
  // English, then 22 languages, each in its own script
  await expect(dialog.getByRole('radiogroup').first().getByRole('radio')).toHaveCount(23);
  await page.screenshot({ path: testInfo.outputPath('languages.png') });
  await dialog
    .getByRole('radiogroup', { name: 'Choose your language' })
    .getByRole('radio', { name: 'ગુજરાતી' })
    .click();
  await expect(page.getByRole('button', { name: gu['toolbar.more'] })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('gu');
  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.load('16px "Noto Sans Gujarati"', 'ગુજરાતી');
    return document.fonts.check('16px "Noto Sans Gujarati"', 'ગુજરાતી');
  });
  expect(fontLoaded).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: gu['toolbar.more'] })).toBeVisible();
});

test('Urdu turns the page right to left and the board still works', async ({ page }, testInfo) => {
  const ur = (await import('../src/i18n/locales/ur')).default;
  await openBoard(page);
  await openLanguages(page);
  await page
    .getByTestId('language-dialog')
    .getByRole('radiogroup', { name: 'Choose your language' })
    .getByRole('radio', { name: 'اردو' })
    .click();
  await expect(page.getByRole('button', { name: ur['toolbar.more'] })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  // The toolbar and page bar stay on screen
  for (const id of ['toolbar', 'page-bar']) {
    const box = (await page.getByTestId(id).boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  }
  // "Next" points left in a right-to-left page
  const nextIcon = page.getByRole('button', { name: ur['pages.next'] }).locator('svg');
  await expect(nextIcon).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
  await page.getByRole('button', { name: ur['pages.add'] }).click();
  await expect(page.getByTestId('page-counter')).toContainText('2');
  await page.screenshot({ path: testInfo.outputPath('urdu.png') });
});

test('a second language shows tool names in both languages, and finds tools by either', async ({
  page,
}, testInfo) => {
  const hi = (await import('../src/i18n/locales/hi')).hi;
  await openBoard(page);
  await openLanguages(page);
  await page.getByTestId('second-language').getByRole('radio', { name: 'हिन्दी' }).click();
  await page.getByRole('button', { name: 'More tools' }).click();
  const timer = page.getByTestId('more-panel').locator('[data-more-tool="timer"]');
  await expect(timer).toContainText('Timer');
  await expect(timer).toContainText(hi['tool.timer']);
  await page.screenshot({ path: testInfo.outputPath('bilingual.png') });
  await page.getByTestId('tool-search').fill(hi['tool.timer']);
  await expect(timer).toBeVisible();
  // Tooltips carry both names
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-tool="pen"]').first()).toHaveAttribute(
    'title',
    new RegExp(`Pen · ${hi['tool.pen']}`),
  );
  // Back to one language
  await openLanguages(page);
  await page.getByTestId('second-language').getByRole('radio', { name: 'None' }).click();
  await page.getByRole('button', { name: 'More tools' }).click();
  await expect(timer).not.toContainText(hi['tool.timer']);
});

test('type in your language: Latin letters become Tamil and go on the board', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('type');
  await page.getByTestId('more-panel').locator('[data-more-tool="type-in-language"]').click();
  const dialog = page.getByTestId('typing');
  await dialog.getByTestId('typing-lang').selectOption('ta');
  await dialog.getByTestId('typing-input').fill('vaNakkam');
  await expect(dialog.getByTestId('typing-output')).toHaveText('வணக்கம்');
  await dialog.getByTestId('typing-place').click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__boardx!.engine!.getScene().elements.map((e) => (e as { text?: string }).text),
      ),
    )
    .toContain('வணக்கம்');
});
