import { test, expect, type Locator, type Page } from '@playwright/test';
import { drawStroke, openBoard } from './helpers';

const elements = (page: Page) =>
  page.evaluate(() =>
    window.__boardx!.engine!.getScene().elements.map((e) => ({
      id: e.id,
      type: e.type as string,
      strokeColor: e.strokeColor as string,
      backgroundColor: e.backgroundColor as string,
      fontSize: e.fontSize as number,
      fontFamily: e.fontFamily as number,
      width: e.width as number,
    })),
  );

const panelOf = (page: Page) => page.getByTestId('options-panel');
/** One headed section of the settings panel */
const section = (panel: Locator, name: string) => panel.getByRole('group', { name, exact: true });
const pick = (panel: Locator, group: string, choice: string) =>
  section(panel, group).getByRole('button', { name: choice, exact: true }).click();

test('settings panel: under the toolbar on the left; the pen and text share a colour; a selected text gets a bigger heading font', async ({
  page,
}) => {
  await openBoard(page);
  const panel = panelOf(page);
  // The pen: colour, thickness and opacity, every choice in view
  await expect(panel).toHaveAccessibleName('Options: Pen');
  for (const name of ['Colour', 'Thickness', 'Opacity']) {
    await expect(section(panel, name)).toBeVisible();
  }
  await expect(section(panel, 'Colour').getByRole('button')).toHaveCount(6);
  // On the left edge, just under the toolbar (one row at the top centre)
  const bar = (await page.getByTestId('toolbar').boundingBox())!;
  const box = (await panel.boundingBox())!;
  expect(bar.height).toBeLessThan(80);
  expect(Math.abs(bar.x + bar.width / 2 - 640)).toBeLessThan(2);
  expect(box.x).toBe(12);
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height);

  await page.getByTestId('toolbar').locator('[data-tool="text"]').click();
  await expect(panel).toHaveAccessibleName('Options: Text');
  await pick(panel, 'Colour', 'Red');
  await page.getByTestId('toolbar').locator('[data-tool="pen"]').click();
  await expect(panel).toHaveAccessibleName('Options: Pen');
  // The colour is shared with the text tool
  await expect(
    section(panel, 'Colour').getByRole('button', { name: 'Red', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await drawStroke(page, 700, 400);
  await expect
    .poll(async () => (await elements(page)).map((e) => e.strokeColor))
    .toEqual(['#e03131']);

  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.addText({ text: 'Photosynthesis', x: 600, y: 200 });
  });
  await expect.poll(async () => (await elements(page)).length).toBe(2);
  const before = (await elements(page))[1];
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.select(engine.elementIds().slice(-1));
  });
  await expect(panel).toHaveAccessibleName('Options: 1 selected');
  await pick(panel, 'Text size', 'Extra large');
  await pick(panel, 'Font', 'Heading');
  await expect.poll(async () => (await elements(page))[1].fontSize).toBe(56);
  const after = (await elements(page))[1];
  expect(after.fontFamily).toBe(7);
  // Measured again: the box grew with the text
  expect(after.width).toBeGreaterThan(before.width * 2);
  await expect(
    section(panel, 'Text size').getByRole('button', { name: 'Extra large' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('settings panel: fill a shape, sharp corners, duplicate it, undo', async ({ page }) => {
  await openBoard(page);
  await page.getByTestId('toolbar').locator('[data-tool="shapes"]').click();
  await page.getByTestId('toolbar').locator('[data-tool="rectangle"]').click();
  const panel = panelOf(page);
  await expect(section(panel, 'Fill')).toBeVisible();
  await page.mouse.move(600, 300);
  await page.mouse.down();
  await page.mouse.move(760, 420, { steps: 5 });
  await page.mouse.up();
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.select(engine.elementIds());
  });
  await pick(panel, 'Fill', 'Light yellow');
  await expect.poll(async () => (await elements(page))[0].backgroundColor).toBe('#ffec99');
  await pick(panel, 'Corners', 'Sharp corners');
  await expect
    .poll(() => page.evaluate(() => window.__boardx!.engine!.getScene().elements[0].roundness))
    .toBeNull();
  await pick(panel, 'Arrange', 'Duplicate');
  await expect.poll(async () => (await elements(page)).length).toBe(2);
  expect((await elements(page))[1].backgroundColor).toBe('#ffec99');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await elements(page)).length).toBe(1);
});

test('settings panel: an arrow drawn with both heads and half see-through (the slider)', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByTestId('toolbar').locator('[data-tool="shapes"]').click();
  await page.getByTestId('toolbar').locator('[data-tool="arrow"]').click();
  const panel = panelOf(page);
  await pick(panel, 'Arrowheads', 'Arrowheads at both ends');
  await panel.getByRole('slider', { name: 'Opacity' }).fill('50');
  await expect(section(panel, 'Opacity')).toContainText('50%');
  await page.mouse.move(500, 300);
  await page.mouse.down();
  await page.mouse.move(760, 360, { steps: 5 });
  await page.mouse.up();
  const arrows = () =>
    page.evaluate(() =>
      window
        .__boardx!.engine!.getScene()
        .elements.filter((e) => e.type === 'arrow')
        .map((e) => ({ start: e.startArrowhead, end: e.endArrowhead, opacity: e.opacity })),
    );
  await expect.poll(arrows).toEqual([{ start: 'arrow', end: 'arrow', opacity: 50 }]);
  // Selected again: the panel shows what it has, and a change goes to it
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.select(engine.elementIds());
  });
  await expect(panel.getByRole('slider', { name: 'Opacity' })).toHaveValue('50');
  await pick(panel, 'Arrowheads', 'No arrowheads');
  await expect.poll(arrows).toEqual([{ start: null, end: null, opacity: 50 }]);
  // One slider move is one Undo step
  await panel.getByRole('slider', { name: 'Opacity' }).fill('80');
  await expect.poll(async () => (await arrows())[0].opacity).toBe(80);
  // (The slider keeps the keyboard, so: the toolbar's Undo)
  await page.getByTestId('toolbar').locator('[data-tool="undo"]').click();
  await expect.poll(async () => (await arrows())[0].opacity).toBe(50);
});

test('settings panel: bold, italic, underlined, struck-through and highlighted text, selected and new', async ({
  page,
}) => {
  await openBoard(page);
  const texts = () =>
    page.evaluate(() =>
      window
        .__boardx!.engine!.getScene()
        .elements.filter((e) => e.type === 'text' && !e.isDeleted)
        .map((e) => ({
          text: e.text as string,
          width: e.width as number,
          height: e.height as number,
          custom: (e.customData ?? {}) as Record<string, unknown>,
        })),
    );
  await page.evaluate(() =>
    window.__boardx!.engine!.addText({ text: 'Photosynthesis', x: 500, y: 200 }),
  );
  await expect.poll(async () => (await texts()).length).toBe(1);
  const before = (await texts())[0].width;
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.select(engine.elementIds());
  });
  const panel = panelOf(page);
  await pick(panel, 'Text style', 'Bold');
  await expect.poll(async () => (await texts())[0].custom.bold).toBe(true);
  // Drawn and measured bold: the box got wider, and keeps its height
  expect((await texts())[0].width).toBeGreaterThan(before);
  expect((await texts())[0].height).toBeGreaterThan(20);
  await expect(
    section(panel, 'Text style').getByRole('button', { name: 'Bold', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await texts())[0].custom.bold).toBeFalsy();
  await pick(panel, 'Text style', 'Underline');
  await pick(panel, 'Text style', 'Strikethrough');
  await expect
    .poll(async () => (await texts())[0].custom)
    .toMatchObject({ underline: true, strike: true });
  await pick(panel, 'Highlight', 'Light green');
  await expect.poll(async () => (await texts())[0].custom.highlight).toBe('#b2f2bb');

  // New text: italic on the text tool, then type
  await page.getByTestId('toolbar').locator('[data-tool="text"]').click();
  await pick(panel, 'Text style', 'Italic');
  await page.mouse.click(600, 450);
  await page.keyboard.type('Leaf');
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await texts()).find((t) => t.text === 'Leaf')?.custom.italic)
    .toBe(true);
});

test('settings panel folds to its title, remembered after a reload', async ({ page }) => {
  await openBoard(page);
  const panel = panelOf(page);
  const open = (await panel.boundingBox())!;
  await panel.getByRole('button', { name: 'Hide options' }).click();
  await expect(section(panel, 'Colour')).toHaveCount(0);
  expect((await panel.boundingBox())!.height).toBeLessThan(open.height / 3);
  await page.reload();
  await expect(panel.getByRole('button', { name: 'Show options' })).toBeVisible();
  await panel.getByRole('button', { name: 'Show options' }).click();
  await expect(section(panel, 'Colour')).toBeVisible();
});

test('on a phone the toolbar wraps and the settings panel starts folded', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openBoard(page);
  const bar = (await page.getByTestId('toolbar').boundingBox())!;
  expect(bar.x + bar.width).toBeLessThanOrEqual(390);
  await expect(panelOf(page).getByRole('button', { name: 'Show options' })).toBeVisible();
  // Writing still works in the middle of the screen
  await drawStroke(page, 200, 450, 120);
  await expect.poll(async () => (await elements(page)).length).toBe(1);
});
