import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { encodeBoardFile } from '../src/storage/boardFile';

// Measured on the production build (what teachers run), served by `vite preview`.
test.use({ baseURL: 'http://localhost:5200' });

interface Stats {
  count: number;
  median: number;
  p95: number;
  max: number;
}
interface Report {
  down: Stats;
  move: Stats;
}

/** Strokes drawn at a hand-like pace (one move every ~8 ms), away from the toolbar and panel. */
async function writeStrokes(page: Page, strokes = 4, moves = 40) {
  for (let s = 0; s < strokes; s++) {
    const y0 = 220 + s * 90;
    await page.mouse.move(300, y0);
    await page.mouse.down();
    for (let i = 1; i <= moves; i++) {
      await page.mouse.move(300 + i * 12, y0 + Math.sin(i / 4) * 25);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();
    await page.waitForTimeout(150);
  }
}

async function readReport(page: Page): Promise<Report> {
  const raw = await page.getByTestId('latency-panel').getAttribute('data-report');
  return JSON.parse(raw!);
}

/** A busy board: `n` hand-drawn-looking strokes spread over the visible page. */
function busyBoardFile(n: number): Buffer {
  const elements = Array.from({ length: n }, (_, i) => {
    const points = Array.from({ length: 24 }, (_, k) => [k * 6, Math.sin((k + i) / 3) * 12]);
    return {
      id: `bulk${i}`,
      type: 'freedraw',
      x: ((i * 37) % 1000) + 120,
      y: ((i * 53) % 110) + 40,
      width: 140,
      height: 24,
      points,
      pressures: [],
      simulatePressure: true,
      strokeColor: '#1e1e1e',
      strokeWidth: 2,
      opacity: 100,
      version: 2,
      versionNonce: i + 1,
      seed: i + 1,
      index: `a${String(i + 100).padStart(5, '0')}`,
    };
  });
  return Buffer.from(encodeBoardFile([{ elements, files: {} }]));
}

async function openLatencyTest(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('boardx.settings', JSON.stringify({ onboarded: true })),
  );
  await page.goto('/');
  await expect(page.getByTestId('board-root')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill('latency');
  await page.getByTestId('more-panel').getByRole('button', { name: 'Ink latency test' }).click();
  await expect(page.getByTestId('latency-panel')).toBeVisible();
}

test('pen-down to pixel latency (Gate 1: under 30 ms)', async ({ page }, info) => {
  test.setTimeout(120_000);
  await openLatencyTest(page);
  const panel = page.getByTestId('latency-panel');

  // Empty page, a typical lesson page (300 strokes), and a stress page (2000 strokes, all in view).
  const results: Record<string, Report> = {};
  for (const [name, strokes] of [
    ['empty', 0],
    ['typical', 300],
    ['stress', 2000],
  ] as const) {
    if (strokes > 0) {
      await page.locator('[data-testid="file-input"]').setInputFiles({
        name: `${name}.boardx`,
        mimeType: 'application/octet-stream',
        buffer: busyBoardFile(strokes),
      });
      await expect(page.getByTestId('import-result')).toContainText('Opened');
      await page.waitForTimeout(500);
    }
    await panel.getByRole('button', { name: 'Start over' }).click();
    await writeStrokes(page);
    results[name] = await readReport(page);
  }

  const log = {
    ...results,
    build: 'production',
    browser: info.project.name,
    at: new Date().toISOString(),
  };
  console.log('Ink latency (ms):', JSON.stringify(log, null, 2));
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/ink-latency.json', JSON.stringify(log, null, 2));

  for (const name of ['empty', 'typical', 'stress']) {
    expect(results[name].move.count, name).toBeGreaterThan(100);
    expect(results[name].move.median, `${name}: pen moving`).toBeLessThan(30);
  }
  for (const name of ['empty', 'typical']) {
    expect(results[name].down.count, name).toBeGreaterThan(0);
    expect(results[name].down.median, `${name}: pen down`).toBeLessThan(30);
  }
});
