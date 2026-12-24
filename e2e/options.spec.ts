import { test, expect, type Page } from '@playwright/test';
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

test('options bar: the pen and text tools share a colour; a selected text gets a bigger heading font', async ({
  page,
}) => {
  await openBoard(page);
  const bar = page.getByTestId('options-bar');
  // The pen: colour, thickness and opacity, beside the toolbar
  await expect(bar).toHaveAccessibleName('Options: Pen');
  await expect(bar.getByRole('button')).toHaveCount(3);
  await page.getByTestId('toolbar').locator('[data-tool="text"]').click();
  await expect(bar).toHaveAccessibleName('Options: Text');
  await bar.getByRole('button', { name: /^Colour/ }).click();
  await bar.getByRole('button', { name: 'Red' }).click();
  await page.getByTestId('toolbar').locator('[data-tool="pen"]').click();
  await expect(bar).toHaveAccessibleName('Options: Pen');
  // The colour is shared with the text tool
  await expect(bar.getByRole('button', { name: 'Colour: Red' })).toBeVisible();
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
  await expect(bar).toHaveAccessibleName('Options: 1 selected');
  // The bar sits just above the selected text, not over it
  const box = (await bar.boundingBox())!;
  const text = await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    const b = engine.getSelectionBounds()!;
    return engine.sceneToClient(b.x, b.y);
  });
  expect(box.y + box.height).toBeLessThanOrEqual(text.y);
  await bar.getByRole('button', { name: /^Text size/ }).click();
  await bar.getByRole('button', { name: 'Extra large' }).click();
  await bar.getByRole('button', { name: /^Font/ }).click();
  await bar.getByRole('button', { name: 'Heading' }).click();
  await expect.poll(async () => (await elements(page))[1].fontSize).toBe(56);
  const after = (await elements(page))[1];
  expect(after.fontFamily).toBe(7);
  // Measured again: the box grew with the text
  expect(after.width).toBeGreaterThan(before.width * 2);
  await expect(bar.getByRole('button', { name: 'Text size: Extra large' })).toBeVisible();
});

test('options bar: fill a shape, duplicate it, undo', async ({ page }) => {
  await openBoard(page);
  await page.getByTestId('toolbar').locator('[data-tool="shapes"]').click();
  await page.getByTestId('toolbar').locator('[data-tool="rectangle"]').click();
  const bar = page.getByTestId('options-bar');
  await expect(bar.getByRole('button', { name: /^Fill/ })).toBeVisible();
  await page.mouse.move(600, 300);
  await page.mouse.down();
  await page.mouse.move(760, 420, { steps: 5 });
  await page.mouse.up();
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.select(engine.elementIds());
  });
  await bar.getByRole('button', { name: /^Fill/ }).click();
  await bar.getByRole('button', { name: 'Light yellow' }).click();
  await expect.poll(async () => (await elements(page))[0].backgroundColor).toBe('#ffec99');
  // Sharp corners
  await bar.getByRole('button', { name: /^Corners/ }).click();
  await bar.getByRole('button', { name: 'Sharp corners' }).click();
  await expect
    .poll(() => page.evaluate(() => window.__boardx!.engine!.getScene().elements[0].roundness))
    .toBeNull();
  await bar.getByRole('button', { name: 'Duplicate' }).click();
  await expect.poll(async () => (await elements(page)).length).toBe(2);
  expect((await elements(page))[1].backgroundColor).toBe('#ffec99');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await elements(page)).length).toBe(1);
});

test('options bar: an arrow drawn with both heads and half see-through', async ({ page }) => {
  await openBoard(page);
  await page.getByTestId('toolbar').locator('[data-tool="shapes"]').click();
  await page.getByTestId('toolbar').locator('[data-tool="arrow"]').click();
  const bar = page.getByTestId('options-bar');
  await bar.getByRole('button', { name: /^Arrowheads/ }).click();
  await bar.getByRole('button', { name: 'Arrowheads at both ends' }).click();
  await bar.getByRole('button', { name: /^Opacity/ }).click();
  await bar.getByRole('button', { name: '50%' }).click();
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
  // Selected again: the bar shows what it has, and a change goes to it
  await page.evaluate(() => {
    const engine = window.__boardx!.engine!;
    engine.select(engine.elementIds());
  });
  await expect(bar.getByRole('button', { name: 'Opacity: 50%' })).toBeVisible();
  await bar.getByRole('button', { name: /^Arrowheads/ }).click();
  await bar.getByRole('button', { name: 'No arrowheads' }).click();
  await expect.poll(arrows).toEqual([{ start: null, end: null, opacity: 50 }]);
});

test('options bar: bold, italic, underlined and struck-through text, selected and new', async ({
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
  const bar = page.getByTestId('options-bar');
  await bar.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect.poll(async () => (await texts())[0].custom.bold).toBe(true);
  // Drawn and measured bold: the box got wider, and keeps its height
  expect((await texts())[0].width).toBeGreaterThan(before);
  expect((await texts())[0].height).toBeGreaterThan(20);
  await expect(bar.getByRole('button', { name: 'Bold', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await texts())[0].custom.bold).toBeFalsy();
  // Underline and strikethrough
  await bar.getByRole('button', { name: 'Underline', exact: true }).click();
  await bar.getByRole('button', { name: 'Strikethrough', exact: true }).click();
  await expect
    .poll(async () => (await texts())[0].custom)
    .toMatchObject({ underline: true, strike: true });
  // A highlight colour behind the words
  await bar.getByRole('button', { name: /^Highlight/ }).click();
  await bar.getByRole('button', { name: 'Light green' }).click();
  await expect.poll(async () => (await texts())[0].custom.highlight).toBe('#b2f2bb');

  // New text: italic on the text tool, then type
  await page.getByTestId('toolbar').locator('[data-tool="text"]').click();
  await bar.getByRole('button', { name: 'Italic', exact: true }).click();
  await page.mouse.click(600, 450);
  await page.keyboard.type('Leaf');
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => (await texts()).find((t) => t.text === 'Leaf')?.custom.italic)
    .toBe(true);
});
