import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { drawStroke, openBoard } from './helpers';
import { makePdf } from './fixtures/makePdf';

async function runTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

/** Every page's scene plus a fingerprint of how it renders. */
async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const { engine, session } = window.__boardx!;
    const scenes = session!.allPageScenes();
    const renders: string[] = [];
    for (const scene of scenes) {
      if (!scene.elements.length) {
        renders.push('blank');
        continue;
      }
      const bytes = new Uint8Array(
        await (await engine!.exportPng(scene, { scale: 1 })).arrayBuffer(),
      );
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      renders.push(Array.from(new Uint8Array(digest), (b) => b.toString(16)).join(''));
    }
    return { scenes, renders };
  });
}

test('a saved board file reopens identically on another device', async ({ page, browser }) => {
  test.setTimeout(60_000);
  await openBoard(page);
  // Page 1: strokes. Page 2: an imported PDF page with writing on it. Page 3: text. Page 4: blank.
  await drawStroke(page, 500, 300);
  await drawStroke(page, 700, 400);
  await page.locator('[data-testid="file-input"]').setInputFiles({
    name: 'chapter.pdf',
    mimeType: 'application/pdf',
    buffer: await makePdf(1),
  });
  await expect(page.getByTestId('page-counter')).toContainText('2 / 2');
  await drawStroke(page, 640, 360);
  await page.evaluate(() => {
    const { engine, session } = window.__boardx!;
    session!.addPage();
    engine!.addText({ text: 'Photosynthesis · प्रकाश संश्लेषण', x: 200, y: 200 });
    session!.addPage();
  });
  await page.waitForTimeout(400);
  const before = await snapshot(page);
  expect(before.scenes).toHaveLength(4);

  const downloading = page.waitForEvent('download');
  await runTool(page, 'save', 'Save board file');
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^BoardX \d{4}-\d{2}-\d{2}\.boardx$/);
  const file = await download.path();
  await expect(page.getByTestId('notice')).toContainText('Saved');

  // A fresh browser profile (another device): open the file there.
  const other = await browser.newContext();
  const page2 = await other.newPage();
  await openBoard(page2);
  await drawStroke(page2, 400, 400); // something already on that board
  await page2.locator('[data-testid="file-input"]').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/octet-stream',
    buffer: await readFile(file),
  });
  await expect(page2.getByTestId('import-result')).toContainText('Opened');
  await expect(page2.getByTestId('page-counter')).toContainText('1 / 4');
  const after = await snapshot(page2);
  expect(after.scenes).toEqual(before.scenes);
  expect(after.renders).toEqual(before.renders);

  // The board that was there before is one Undo away.
  await page2.keyboard.press('Control+z');
  await expect(page2.getByTestId('page-counter')).toContainText('1 / 1');
  await other.close();
});

test('save as PDF has one page per board page; save page as picture gives a PNG', async ({
  page,
}) => {
  await openBoard(page);
  await drawStroke(page, 500, 300);
  await page.evaluate(() => window.__boardx!.session!.addPage());
  await drawStroke(page, 600, 350);
  await page.evaluate(() => window.__boardx!.session!.addPage());

  const pdfDownload = page.waitForEvent('download');
  await runTool(page, 'pdf', 'Save as PDF');
  const pdf = await PDFDocument.load(await readFile((await (await pdfDownload).path())!));
  expect(pdf.getPageCount()).toBe(3);

  // The current page (3) is blank: nothing to save, and the user is told.
  await runTool(page, 'picture', 'Save page as picture');
  await expect(page.getByTestId('notice')).toContainText('This page is empty');

  await page.evaluate(() => window.__boardx!.session!.previousPage());
  const pngDownload = page.waitForEvent('download');
  await runTool(page, 'picture', 'Save page as picture');
  const png = await readFile((await (await pngDownload).path())!);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect((await pngDownload).suggestedFilename()).toMatch(/ - 2\.png$/);
});
