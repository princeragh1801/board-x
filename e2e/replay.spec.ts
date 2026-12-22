import { test, expect, chromium, type Page } from '@playwright/test';
import { drawStroke, elementCount, openBoard } from './helpers';
import { fakeSpeech } from './speech';
import { packLesson, type Lesson } from '../src/replay/lesson';
import { TimelineRecorder } from '../src/replay/timeline';
import type { SceneElement } from '../src/canvas/types';

async function openTool(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByTestId('tool-search').fill(search);
  await page.getByTestId('more-panel').getByRole('button', { name }).click();
}

/** Move the replay slider (a range input) to ms. */
async function seekTo(page: Page, ms: number) {
  await page.getByTestId('replay-seek').evaluate((el: HTMLInputElement, v) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, ms);
}

/** A silent mono WAV of the given length (8 kHz, 8-bit). */
function silentWav(seconds: number): Uint8Array {
  const rate = 8000;
  const n = rate * seconds;
  const buf = Buffer.alloc(44 + n, 128);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n, 40);
  return new Uint8Array(buf);
}

/** A 10-minute lesson: one stroke every 10 seconds, a new page at 5 minutes, and its audio. */
async function tenMinuteLessonFile(): Promise<Buffer> {
  const rec = new TimelineRecorder();
  let els: SceneElement[] = [];
  let page = 'p1';
  rec.capture(page, { elements: [], files: {} }, 0);
  for (let i = 1; i < 60; i++) {
    const t = i * 10_000;
    if (t === 300_000) {
      page = 'p2';
      els = [];
    }
    els = [
      ...els,
      {
        id: `s${i}`,
        version: 1,
        type: 'rectangle',
        index: `a${String(i).padStart(3, '0')}`,
        x: (i % 6) * 120,
        y: Math.floor((i % 30) / 6) * 120,
        width: 100,
        height: 100,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        roughness: 0,
        opacity: 100,
        angle: 0,
        seed: i,
        versionNonce: i,
        isDeleted: false,
        groupIds: [],
        boundElements: null,
        updated: 1,
        link: null,
        locked: false,
        frameId: null,
        roundness: null,
        strokeStyle: 'solid',
      },
    ];
    rec.capture(page, { elements: els, files: {} }, t);
  }
  const lesson: Lesson = {
    id: 'Ltest10min',
    title: 'Ten-minute lesson',
    createdAt: Date.now(),
    duration: 600_000,
    timeline: rec.finish(600_000),
    audio: new Blob([silentWav(600) as BlobPart], { type: 'audio/wav' }),
  };
  return Buffer.from(await packLesson(lesson));
}

/** Strokes the 10-minute lesson shows at time t (ms) */
const expectedAt = (t: number) => {
  const i = Math.min(59, Math.floor(t / 10_000));
  return i < 30 ? i : i - 29;
};

test('lesson replay: a 10-minute lesson replays in sync with its audio', async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page);
  await openTool(page, 'recordings', 'Lesson recordings');
  await page.getByTestId('lesson-file-input').setInputFiles({
    name: 'lesson.boardx-lesson',
    mimeType: 'application/zip',
    buffer: await tenMinuteLessonFile(),
  });
  const replay = page.getByTestId('replay');
  await expect(replay).toBeVisible();
  await expect(page.getByTestId('replay-time')).toHaveText('0:00 / 10:00');

  for (const at of [95_000, 299_000, 301_000, 575_000]) {
    await seekTo(page, at);
    await page.getByTestId('replay-play').click(); // play
    await page.waitForTimeout(1500);
    // Read the audio clock and the board at the same moment
    const { audioMs, count } = await page.evaluate(() => ({
      audioMs: document.querySelector('audio')!.currentTime * 1000,
      count: window.__boardx!.engine!.getScene().elements.length,
    }));
    await page.getByTestId('replay-play').click(); // pause
    expect(audioMs).toBeGreaterThan(at + 1000);
    expect(audioMs).toBeLessThan(at + 2500);
    // The board matches the audio time (allow one frame either side of a stroke boundary)
    const ok = [expectedAt(audioMs - 100), expectedAt(audioMs), expectedAt(audioMs + 100)];
    expect(ok).toContain(count);
    await expect(replay).toHaveAttribute('data-page', audioMs < 300_000 ? '1' : '2');
  }

  // The board can't be edited during a replay: toolbars hidden, undo and tool keys ignored
  await expect(page.getByTestId('page-bar')).toBeHidden();
  const before = await elementCount(page);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('r');
  await page.waitForTimeout(200);
  expect(await elementCount(page)).toBe(before);

  // Closing gives the board back unchanged
  await page.getByRole('button', { name: 'Close the replay' }).click();
  await expect(replay).toHaveCount(0);
  await expect.poll(() => elementCount(page)).toBe(0);
});

test('lesson replay: record with the microphone, replay stroke by stroke, share by link', async ({
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const context = await browser.newContext({ baseURL });
    await context.grantPermissions(['microphone']);
    const page = await context.newPage();
    // Playwright's headless Chromium crashes when asked about on-device speech (real Chrome
    // doesn't): the lesson transcript listens through a stand-in
    await fakeSpeech(page);
    await openBoard(page);

    await openTool(page, 'record', 'Record lesson');
    const badge = page.getByTestId('recording');
    await expect(badge).toContainText('Recording');
    await expect(badge).not.toContainText('no microphone');
    for (const x of [400, 600, 800]) {
      await drawStroke(page, x, 300, 120);
      await page.waitForTimeout(700);
    }
    await page.getByRole('button', { name: 'Add page' }).click();
    await page.waitForTimeout(500);
    await drawStroke(page, 600, 350, 160);
    await page.waitForTimeout(500);
    await page.getByTestId('recording-stop').click();
    await expect(badge).toHaveCount(0);
    await expect(page.getByText('Lesson saved')).toBeVisible();

    await openTool(page, 'recordings', 'Lesson recordings');
    const item = page.getByTestId('lesson-item');
    await expect(item).toHaveCount(1);
    await expect(item).not.toContainText('no voice');
    await item.getByRole('button', { name: /^Play / }).click();
    const replay = page.getByTestId('replay');
    await expect(replay).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('replay.png') });

    // Stroke by stroke: the first page fills up, then the second page appears
    await seekTo(page, 0);
    await expect.poll(() => elementCount(page)).toBe(0);
    await page.getByTestId('replay-play').click();
    await expect.poll(() => elementCount(page), { timeout: 5000 }).toBe(1);
    await expect.poll(() => elementCount(page), { timeout: 5000 }).toBe(3);
    await expect(replay).toHaveAttribute('data-page', '2', { timeout: 5000 });
    await expect.poll(() => elementCount(page), { timeout: 5000 }).toBe(1);

    // Share: the link opens the same lesson on another device
    await page.getByRole('button', { name: 'Share this lesson' }).click();
    const link = await page.getByTestId('lesson-link').textContent();
    expect(link).toMatch(/\?lesson=[a-z0-9]{12}/);
    const viewer = await (
      await browser.newContext({ viewport: { width: 412, height: 915 } })
    ).newPage();
    await openBoard(viewer, link!.replace(/^https?:\/\/[^/]+/, baseURL!));
    const theirs = viewer.getByTestId('replay');
    await expect(theirs).toBeVisible();
    await seekTo(viewer, 999_999);
    await expect(theirs).toHaveAttribute('data-page', '2');
    await expect.poll(() => elementCount(viewer)).toBe(1);
  } finally {
    await browser.close();
  }
});
