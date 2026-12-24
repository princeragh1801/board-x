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
  // The pen: colour and thickness, beside the toolbar
  await expect(bar).toHaveAccessibleName('Options: Pen');
  await expect(bar.getByRole('button')).toHaveCount(2);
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
  await bar.getByRole('button', { name: 'Duplicate' }).click();
  await expect.poll(async () => (await elements(page)).length).toBe(2);
  expect((await elements(page))[1].backgroundColor).toBe('#ffec99');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await elements(page)).length).toBe(1);
});
