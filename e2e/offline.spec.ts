import { expect, test, type Page } from '@playwright/test';
import { makePdf } from './fixtures/makePdf';
import { DEVANAGARI_FONT, LATIN_FONT, wordRuns, writeRuns } from './handwriting';

// These tests use the production build (with the service worker), served by `vite preview`.
test.use({ baseURL: 'http://localhost:5200' });

async function openProductionBoard(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('boardx.settings', JSON.stringify({ onboarded: true })),
  );
  await page.goto('/');
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
}

/** First visit: wait until the service worker has downloaded everything, then let it take over. */
async function installServiceWorker(page: Page) {
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return reg.active?.state;
  });
  await page.reload();
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('the app is installable', async ({ page, context }) => {
  await openProductionBoard(page);
  await installServiceWorker(page);
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors).toEqual([]);

  const manifest = await page.evaluate(async () => {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href;
    return (await fetch(href)).json();
  });
  expect(manifest).toMatchObject({ name: 'BoardX', display: 'fullscreen' });
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
});

test('with no network the app opens, writes, imports a PDF and keeps the board', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await openProductionBoard(page);
  await installServiceWorker(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('toolbar')).toBeVisible();
  // The brand's logo (served from brands/<id>/) is cached for offline use too
  expect(await page.evaluate(async () => (await fetch('icon.svg')).ok)).toBe(true);

  // Write: the stroke goes into the undo history.
  const undo = page.getByTestId('toolbar').locator('[data-tool="undo"]');
  await expect(undo).toBeDisabled();
  await page.mouse.move(500, 300);
  await page.mouse.down();
  await page.mouse.move(700, 400, { steps: 10 });
  await page.mouse.up();
  await expect(undo).toBeEnabled();

  // Lazily loaded parts work offline too: PDF import (pdf.js and its worker) and a classroom tool.
  await page.locator('[data-testid="file-input"]').setInputFiles({
    name: 'chapter.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(1),
  });
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2', { timeout: 15_000 });
  await page.getByTestId('toolbar').locator('[data-tool="timer"]').click();
  await expect(page.getByTestId('widget-timer')).toBeVisible();

  // Equations (MathJax, loaded on first use) render offline
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('equation');
  await page
    .getByTestId('more-panel')
    .getByRole('button', { name: 'Equation', exact: true })
    .click();
  await expect(page.getByTestId('equation-preview')).toHaveAttribute('data-state', 'ok', {
    timeout: 15_000,
  });
  await page.keyboard.press('Escape');

  // Indic UI fonts come from the cache.
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('language');
  await page
    .getByTestId('more-panel')
    .getByRole('button', { name: 'Language', exact: true })
    .click();
  await page
    .getByTestId('language-dialog')
    .getByRole('radiogroup', { name: 'Choose your language' })
    .getByRole('radio', { name: 'বাংলা' })
    .click();
  const fontOk = await page.evaluate(async () => {
    await document.fonts.load('16px "Noto Sans Bengali"', 'বাংলা');
    return document.fonts.check('16px "Noto Sans Bengali"', 'বাংলা');
  });
  expect(fontOk).toBe(true);

  // A language that isn't bundled (Telugu) loads from the cache too, with its font
  const te = (await import('../src/i18n/locales/te')).default;
  await page.getByRole('button', { name: 'আরও টুল' }).click();
  await page.getByTestId('tool-search').fill('language');
  await page.getByTestId('more-panel').locator('[data-more-tool="language"]').click();
  await page
    .getByTestId('language-dialog')
    .getByRole('radiogroup')
    .first()
    .getByRole('radio', { name: 'తెలుగు' })
    .click();
  await expect(page.getByRole('button', { name: te['toolbar.more'] })).toBeVisible();
  const teluguFont = await page.evaluate(async () => {
    await document.fonts.load('16px "Noto Sans Telugu"', 'తెలుగు');
    return document.fonts.check('16px "Noto Sans Telugu"', 'తెలుగు');
  });
  expect(teluguFont).toBe(true);

  // Still offline: reload and the board is as we left it.
  await page.reload();
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('page-counter')).toContainText('/ 2');
  await context.setOffline(false);
});

test('with no network, handwriting in English and Hindi is read on the device', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await openProductionBoard(page);
  await installServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');

  const read = async (word: string, font: string, lang: 'English' | 'Hindi') => {
    await writeRuns(page, await wordRuns(page, word, font), 460, 200);
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('tool-search').fill('handwriting');
    await page
      .getByTestId('more-panel')
      .getByRole('button', { name: 'Handwriting to text', exact: true })
      .click();
    const dialog = page.getByTestId('handwriting');
    await dialog.getByRole('radio', { name: lang }).click();
    await expect(dialog.getByTestId('hw-status')).toHaveAttribute('data-status', 'done', {
      timeout: 30_000,
    });
    await expect(dialog.getByTestId('hw-text')).toHaveValue(word);
    await dialog.getByRole('button', { name: 'Put text on the board' }).click();
    await expect(dialog).toHaveCount(0);
  };
  await read('HELLO', LATIN_FONT, 'English');
  await read('भारत', DEVANAGARI_FONT, 'Hindi');
});
