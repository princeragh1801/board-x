import { expect, test, type Browser, type Page } from '@playwright/test';
import { openBoard } from './helpers';

/** The production build (service worker, offline cache) and the dev build (board inspectable) */
const PRODUCTION = 'http://localhost:5200/';
const DEV = 'http://localhost:5199/';

const ENGLISH_PAGE = `
    <h1>How Plants Make Food</h1>
    <h2>1.1 Leaves at Work</h2>
    <p>Green plants make their own food. Photosynthesis is the process by which green plants
       make food from water and carbon dioxide using sunlight.</p>
    <p>The green pigment in leaves is called chlorophyll. It traps the energy of sunlight.</p>
    <h2>1.2 Taking In Air</h2>
    <p>Leaves have tiny openings on their surface. These tiny pores are called stomata.
       Air enters the leaf through them and water vapour leaves.</p>
    <h2>1.3 Storing Food</h2>
    <p>Plants store extra food as starch. Potatoes and rice are good sources of starch.</p>
    <div class="num">12</div>
`;

// The same kind of page in Hindi; its headings are bold and hardly bigger than the text
const HINDI_PAGE = `
    <h1>पौधे भोजन कैसे बनाते हैं</h1>
    <p><b>पत्तियों का काम</b></p>
    <p>हरे पौधे अपना भोजन स्वयं बनाते हैं। सूर्य के प्रकाश में पौधों द्वारा भोजन बनाने की
       प्रक्रिया को प्रकाश संश्लेषण कहते हैं।</p>
    <p><b>हवा लेना</b></p>
    <p>पत्तियों की सतह पर छोटे छिद्र होते हैं। इन छिद्रों को रंध्र कहते हैं।</p>
`;

/** A printed textbook page (original sample text), photographed: rendered and screenshotted. */
async function textbookPhoto(browser: Browser, body = ENGLISH_PAGE, extra = ''): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  await page.setContent(`
    <style>
      body { margin: 0; padding: 70px 80px; background: #fbf8f1; color: #222;
             font: 26px/1.5 Georgia, 'Times New Roman', serif; ${extra} }
      h1 { font: bold 56px Arial, sans-serif; margin: 0 0 30px; }
      h2 { font: bold 36px Arial, sans-serif; margin: 34px 0 10px; }
      p { margin: 0 0 14px; }
      .num { position: absolute; bottom: 30px; right: 80px; font-size: 20px; }
    </style>
    ${body}
  `);
  const shot = await page.screenshot({ type: 'png', fullPage: true });
  await page.close();
  return shot;
}

async function openOfflineBoard(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('boardx.settings', JSON.stringify({ onboarded: true })),
  );
  await page.goto(PRODUCTION);
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
}

test('a textbook photo becomes lesson pages and a quiz, in one undo step', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const photo = await textbookPhoto(browser);
  await openBoard(page, DEV);

  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('textbook');
  await page
    .getByTestId('more-panel')
    .getByRole('button', { name: 'Lesson from textbook photo', exact: true })
    .click();
  const dialog = page.getByTestId('lesson-photo');
  await dialog.getByTestId('lesson-photo-input').setInputFiles({
    name: 'page12.png',
    mimeType: 'image/png',
    buffer: photo,
  });

  // The outline as read on this device
  await expect(dialog.getByTestId('lesson-photo-title')).toHaveValue('How Plants Make Food', {
    timeout: 60_000,
  });
  await expect(dialog.getByTestId('lesson-photo-section')).toHaveText([
    /^1\.1 Leaves at Work · 4 key points$/,
    /^1\.2 Taking In Air · 3 key points$/,
    /^1\.3 Storing Food · 2 key points$/,
  ]);
  await expect(dialog.getByText('Add a quick check (3 questions)')).toBeVisible();
  await dialog.getByTestId('lesson-photo-make').click();
  await expect(dialog).toHaveCount(0);

  // Title, 3 sections, quick check and the photo, after the first page
  const texts = () =>
    page.evaluate(() =>
      window
        .__boardx!.engine!.getScene()
        .elements.filter((e) => e.type === 'text')
        .map((e) => (e as unknown as { text: string }).text),
    );
  // The page counter: "2 / 7" (the lesson opens on its first page, after the board's own page)
  const counter = page.getByTestId('page-counter');
  await expect(counter).toHaveText(/^2 \/ 7/);
  expect(await texts()).toEqual([
    'How Plants Make Food',
    'In this lesson',
    '•  1.1 Leaves at Work',
    '•  1.2 Taking In Air',
    '•  1.3 Storing Food',
  ]);
  await page.getByRole('button', { name: 'Next page' }).click();
  expect((await texts())[0]).toBe('1.1 Leaves at Work');
  expect((await texts()).join(' ')).toContain('The green pigment in leaves is called chlorophyll.');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next page' }).click();
  const check = await texts();
  expect(check[0]).toBe('Quick check');
  expect(check.slice(1).join(' ')).toMatch(
    /^1\. {2}______ is the process by which green plants .+ 2\. {2}The green pigment in leaves is called ______\. 3\. {2}These tiny pores are called ______\.$/,
  );

  // One undo takes the whole lesson away
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(counter).toHaveText(/^1 \/ 1/);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(counter).toHaveText(/^2 \/ 7/);

  // The Quiz tool offers the drafted questions
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('quiz');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Quiz and poll' }).click();
  const composer = page.getByTestId('quiz-composer');
  await composer.getByText('Questions from your photo lesson').click();
  await composer.getByRole('button', { name: /tiny pores/ }).click();
  await expect(composer.getByTestId('quiz-question')).toHaveValue(
    'These tiny pores are called ______.',
  );
});

test('with no network, a tilted Hindi page photo is read too', async ({ page, browser }) => {
  test.setTimeout(120_000);
  // A phone photo: a little tilted, slightly soft, with a shadow across it
  const photo = await textbookPhoto(
    browser,
    HINDI_PAGE,
    'transform: rotate(1.5deg); filter: blur(0.5px); background: linear-gradient(110deg, #fbf8f1 40%, #cfc9bc);',
  );
  await openOfflineBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('textbook');
  await page
    .getByTestId('more-panel')
    .getByRole('button', { name: 'Lesson from textbook photo', exact: true })
    .click();
  const dialog = page.getByTestId('lesson-photo');
  await dialog.getByRole('radio', { name: 'Hindi' }).click();
  await dialog.getByTestId('lesson-photo-input').setInputFiles({
    name: 'page.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  await expect(dialog.getByTestId('lesson-photo-title')).toHaveValue('पौधे भोजन कैसे बनाते हैं', {
    timeout: 60_000,
  });
  await expect(dialog.getByTestId('lesson-photo-section')).toHaveText([
    /^पत्तियों का काम · /,
    /^हवा लेना · /,
  ]);
  await expect(dialog.getByTestId('lesson-photo-quick')).toBeChecked();
});
