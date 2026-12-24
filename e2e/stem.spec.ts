import { test, expect, type Page } from '@playwright/test';
import { elementCount, openBoard } from './helpers';

async function openCollege(page: Page) {
  await page.addInitScript(() => {
    const key = 'boardx.settings';
    const s = JSON.parse(localStorage.getItem(key) ?? '{}');
    localStorage.setItem(key, JSON.stringify({ ...s, mode: 'college' }));
  });
  await openBoard(page);
}

async function openTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name, exact: true }).click();
}

const elements = (page: Page) =>
  page.evaluate(
    () => window.__boardx!.engine!.getScene().elements as unknown as Record<string, unknown>[],
  );

test('every maths and science tool is in College mode’s toolbar or in More', async ({ page }) => {
  await openCollege(page);
  await expect(
    page.getByTestId('toolbar').getByRole('button', { name: /^Equation/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'More tools' }).click();
  for (const name of [
    'Ruler',
    'Protractor',
    'Compass',
    'Graph paper',
    'Graph a function',
    'Equation',
    'Laser pointer',
  ]) {
    await page.getByTestId('tool-search').fill(name.split(' ')[0].toLowerCase());
    await expect(
      page.getByTestId('more-panel').getByRole('button', { name, exact: true }),
    ).toBeVisible();
  }
});

test('equations: LaTeX goes on the board as a sharp image', async ({ page }) => {
  await openCollege(page);
  await page
    .getByTestId('toolbar')
    .getByRole('button', { name: /^Equation/ })
    .click();
  const dialog = page.getByTestId('equation');
  await expect(dialog.getByTestId('equation-preview')).toHaveAttribute('data-state', 'ok');
  await dialog.getByTestId('equation-tex').fill('\\frac{1}{');
  await expect(dialog.getByTestId('equation-preview')).toHaveAttribute('data-state', 'error');
  await expect(dialog.getByTestId('equation-place')).toBeDisabled();
  await dialog.getByTestId('equation-tex').fill('E = mc^2');
  await dialog.getByRole('button', { name: '√', exact: true }).click();
  await expect(dialog.getByTestId('equation-tex')).toHaveValue('E = mc^2\\sqrt{x}');
  await expect(dialog.getByTestId('equation-preview')).toHaveAttribute('data-state', 'ok');
  await dialog.getByTestId('equation-place').click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () => (await elements(page)).filter((e) => e.type === 'image').length)
    .toBe(1);
});

test('grapher: a function goes on the board as one movable group of ink', async ({
  page,
}, testInfo) => {
  await openCollege(page);
  await openTool(page, 'graph', 'Graph a function');
  const dialog = page.getByTestId('grapher');
  await dialog.getByTestId('grapher-f1').fill('x +');
  await expect(dialog.getByTestId('grapher-place')).toBeDisabled();
  await dialog.getByTestId('grapher-f1').fill('y = sin x');
  await dialog.getByTestId('grapher-f2').fill('x^2/10 - 3');
  await expect(dialog.getByTestId('grapher-preview').locator('path')).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('grapher.png') });
  await dialog.getByTestId('grapher-place').click();
  const els = await elements(page);
  expect(els.length).toBeGreaterThan(30);
  const groups = new Set(els.map((e) => (e.groupIds as string[])[0]));
  expect(groups.size).toBe(1);
  expect(els.some((e) => e.type === 'text' && e.text === 'y = sin x')).toBe(true);
});

test('ruler, protractor and compass draw on the board', async ({ page }, testInfo) => {
  await openCollege(page);
  // Ruler: a wobbly pen along the edge becomes a straight line
  await openTool(page, 'ruler', 'Ruler');
  const edge = (await page.getByTestId('ruler-edge').boundingBox())!;
  // (Along its middle: its left end is under the settings panel)
  await page.mouse.move(edge.x + 200, edge.y + 14);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++)
    await page.mouse.move(edge.x + 200 + i * 30, edge.y + 14 + (i % 2 ? 8 : -6));
  await page.mouse.up();
  const els = await elements(page);
  expect(els).toHaveLength(1);
  const pts = els[0].points as number[][];
  expect(pts).toHaveLength(2);
  expect(Math.abs(pts[1][1] - pts[0][1])).toBeLessThan(0.5); // straight, horizontal
  await page.getByTestId('ruler').getByRole('button', { name: /^Turn/ }).click();
  await expect(page.getByTestId('ruler')).toHaveAttribute('data-angle', '15');
  await page.screenshot({ path: testInfo.outputPath('ruler.png') });
  await page.getByTestId('ruler').getByRole('button', { name: 'Put away' }).click();

  // Protractor: set 45° with the keyboard and draw it (two rays and the angle mark)
  await openTool(page, 'protractor', 'Protractor');
  const arm = page.getByTestId('protractor-arm');
  await arm.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('protractor')).toHaveAttribute('data-arm', '45');
  await page.getByTestId('protractor-draw').click();
  expect(await elementCount(page)).toBe(4);
  await page.screenshot({ path: testInfo.outputPath('protractor.png') });
  await page.getByTestId('protractor').getByRole('button', { name: 'Put away' }).click();

  // Compass: swing the pencil half way round, then a full circle
  await openTool(page, 'compass', 'Compass');
  const pencil = (await page.getByTestId('compass-pencil').boundingBox())!;
  const pin = (await page.getByTestId('compass-pin').boundingBox())!;
  const c = { x: pin.x + pin.width / 2, y: pin.y + pin.height / 2 };
  const r = pencil.x + pencil.width / 2 - c.x;
  await page.mouse.move(c.x + r, c.y);
  await page.mouse.down();
  for (let d = 10; d <= 180; d += 10) {
    const a = (d * Math.PI) / 180;
    await page.mouse.move(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
  }
  await page.mouse.up();
  expect(await elementCount(page)).toBe(5);
  await page.getByTestId('compass-circle').click();
  expect(await elementCount(page)).toBe(6);
  await expect(page.getByTestId('compass-readout')).toHaveText('Radius 4 cm');
});

test('graph paper is remembered after a reload', async ({ page }) => {
  await openCollege(page);
  await openTool(page, 'graph paper', 'Graph paper');
  expect(await page.evaluate(() => window.__boardx!.engine!.isGraphPaper())).toBe(true);
  await page.reload();
  await page.waitForFunction(() => !!window.__boardx?.engine);
  await expect.poll(() => page.evaluate(() => window.__boardx!.engine!.isGraphPaper())).toBe(true);
});
