import { test, expect, type Page } from '@playwright/test';
import { elementCount, openBoard } from './helpers';

async function centre(page: Page, index: number) {
  const box = (await page.getByTestId('zone-canvas').nth(index).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('team zones: two people write in different zones at the same time', async ({
  page,
}, testInfo) => {
  await openBoard(page);
  const before = await elementCount(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('team');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Team zones' }).click();
  const zones = page.getByTestId('zone');
  await expect(zones).toHaveCount(2);

  // Two fingers touch down together, one in each zone, and move at the same time
  const a = await centre(page, 0);
  const b = await centre(page, 1);
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number; id: number }[],
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p) => ({
        x: p.x,
        y: p.y,
        id: p.id,
        radiusX: 4,
        radiusY: 4,
        force: 1,
      })),
    });
  await touch('touchStart', [
    { ...a, id: 1 },
    { ...b, id: 2 },
  ]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [
      { x: a.x + i * 8, y: a.y + i * 3, id: 1 },
      { x: b.x - i * 8, y: b.y + i * 5, id: 2 },
    ]);
  }
  await touch('touchEnd', []);
  await expect(zones.nth(0)).toHaveAttribute('data-strokes', '1');
  await expect(zones.nth(1)).toHaveAttribute('data-strokes', '1');

  // A finger that slides past the zone edge keeps writing in the zone it started in
  await touch('touchStart', [{ x: a.x, y: a.y + 80, id: 3 }]);
  for (let i = 1; i <= 10; i++) await touch('touchMove', [{ x: a.x + i * 60, y: a.y + 80, id: 3 }]);
  await touch('touchEnd', []);
  await expect(zones.nth(0)).toHaveAttribute('data-strokes', '2');
  await expect(zones.nth(1)).toHaveAttribute('data-strokes', '1');

  // Four teams, scores, then finish: all ink lands on the board as one undo step
  await page.getByRole('radio', { name: '4 teams' }).click();
  await expect(zones).toHaveCount(4);
  // Smaller zones: the earlier ink scales down with its zone and stays in view
  const inkedPixels = (i: number) =>
    page
      .getByTestId('zone-canvas')
      .nth(i)
      .evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let k = 3; k < d.length; k += 4) if (d[k] > 0) n++;
        return n;
      });
  await expect.poll(() => inkedPixels(0)).toBeGreaterThan(200);
  await expect.poll(() => inkedPixels(1)).toBeGreaterThan(100);
  expect(await inkedPixels(3)).toBe(0);
  await zones.nth(2).getByRole('button', { name: 'Give Team 3 a point' }).click();
  await expect(zones.nth(2).getByTestId('zone-score')).toHaveText('1');
  await page.screenshot({ path: testInfo.outputPath('zones.png') });
  await page.getByTestId('zones-finish').click();
  await expect(page.getByTestId('zones')).toHaveCount(0);
  expect(await elementCount(page)).toBe(before + 3);
  await page.keyboard.press('Control+z');
  await expect.poll(() => elementCount(page)).toBe(before);
});

test('team zones: mouse and pen work too, one zone at a time', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('zones');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Team zones' }).click();
  const b = await centre(page, 1);
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.mouse.move(b.x + 100, b.y + 40, { steps: 8 });
  await page.mouse.up();
  const zone = page.getByTestId('zone').nth(1);
  await expect(zone).toHaveAttribute('data-strokes', '1');
  await zone.getByRole('button', { name: 'Eraser' }).click();
  await page.mouse.move(b.x + 50, b.y + 20);
  await page.mouse.down();
  await page.mouse.up();
  await expect(zone).toHaveAttribute('data-strokes', '0');
  await zone.getByRole('button', { name: 'Undo' }).click();
  await expect(zone).toHaveAttribute('data-strokes', '1');
});
