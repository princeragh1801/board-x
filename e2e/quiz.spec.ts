import { test, expect } from '@playwright/test';
import { WebSocket } from 'ws';
import { openBoard } from './helpers';
import { SyncConnection } from '../src/sync/SyncConnection';
import { ClassChannel, classRoom } from '../src/tools/quiz/ClassChannel';

test('a quiz: the teacher asks, 40 students answer at once, results and reports', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const teacher = await (await browser.newContext()).newPage();
  await openBoard(teacher);

  // Write the question
  await teacher.getByRole('button', { name: 'More tools' }).click();
  await teacher.getByTestId('tool-search').fill('quiz');
  await teacher.getByTestId('more-panel').getByRole('button', { name: 'Quiz and poll' }).click();
  await teacher.getByTestId('quiz-question').fill('Which planet is closest to the Sun?');
  for (const [i, text] of ['Venus', 'Mercury', 'Mars', 'Earth'].entries()) {
    await teacher.getByRole('textbox', { name: `Choice ${'ABCD'[i]}` }).fill(text);
  }
  await teacher.getByRole('radio', { name: 'B is the right answer' }).click();
  await teacher.getByTestId('quiz-start').click();

  // The question works offline; "Let phones answer" shares the board and shows the join code
  await teacher
    .getByTestId('activity-card')
    .getByRole('button', { name: 'Let phones answer' })
    .click();
  const code = (await teacher.getByTestId('join-code').textContent())!.replace(' ', '');
  await teacher.keyboard.press('Escape');
  const card = teacher.getByTestId('activity-card');
  await expect(card).toContainText('Which planet is closest to the Sun?');

  // One real student on a phone browser...
  const student = await (
    await browser.newContext({ viewport: { width: 412, height: 915 } })
  ).newPage();
  await openBoard(student, `/?join=${code}`);
  const sheet = student.getByTestId('student-activity');
  await sheet.getByRole('textbox', { name: 'Your name' }).fill('Asha');
  await sheet.getByRole('button', { name: 'Continue' }).click();
  await sheet.getByRole('button', { name: 'B. Mercury' }).click();
  await expect(sheet.getByTestId('student-status')).toContainText('Answer sent');

  // ...and 39 more simulated students who all answer at the same moment
  const sims = Array.from({ length: 39 }, () => {
    const channel = new ClassChannel();
    const sync = new SyncConnection(
      channel.doc,
      { code: classRoom(code), role: 'guest', server: 'ws://localhost:1234' },
      { WebSocketPolyfill: WebSocket, broadcastChannel: false },
    );
    return { channel, sync };
  });
  try {
    await Promise.all(sims.map((s) => s.sync.whenSynced));
    await expect.poll(() => sims.every((s) => s.channel.activity()?.state === 'open')).toBe(true);
    sims.forEach((s, i) =>
      s.channel.submit(`sim-${i}`, { name: `Student ${i + 1}`, at: Date.now(), choice: i % 4 }),
    );

    await expect(card.getByTestId('answered-count')).toContainText('40 answered', {
      timeout: 15_000,
    });
    await expect(card.getByTestId('answered-count')).toContainText('40 joined');

    // Results: 10 + 1 chose Mercury (B)
    await card.getByRole('button', { name: 'Show results' }).click();
    const bars = card.getByTestId('result-bars');
    await expect(bars.locator('li')).toHaveCount(4);
    await expect(bars.locator('li').nth(1)).toHaveAttribute('data-count', '11');
    await card.getByRole('button', { name: 'Stop answers' }).click();
    await card.getByRole('button', { name: 'Show the answer' }).click();
    await expect(bars.locator('li').nth(1)).toHaveClass(/is-correct/);
    await expect(sheet.getByTestId('student-status')).toHaveText('Correct, well done!');

    // Done: the card goes away; the report keeps all 40 answers
    await card.getByRole('button', { name: 'Done' }).click();
    await expect(card).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
    await teacher.getByRole('button', { name: 'More tools' }).click();
    await teacher.getByTestId('tool-search').fill('report');
    await teacher.getByTestId('more-panel').getByRole('button', { name: 'Quiz reports' }).click();
    const report = teacher.getByTestId('report');
    await expect(report).toContainText('40 answers · 28% correct'); // 11 of 40
    const download = teacher.waitForEvent('download');
    await teacher.getByRole('button', { name: 'Download spreadsheet (CSV)' }).click();
    expect((await download).suggestedFilename()).toMatch(/^BoardX quiz report .*\.csv$/);
  } finally {
    sims.forEach((s) => s.sync.destroy());
  }
});

test('poll and fill-in questions show grouped live results', async ({ browser }) => {
  const teacher = await (await browser.newContext()).newPage();
  await openBoard(teacher);
  await teacher.getByRole('button', { name: 'More tools' }).click();
  await teacher.getByTestId('tool-search').fill('quiz');
  await teacher.getByTestId('more-panel').getByRole('button', { name: 'Quiz and poll' }).click();
  await teacher.getByRole('radio', { name: 'Fill in the blank' }).click();
  await teacher.getByTestId('quiz-question').fill('Plants make food by ___');
  await teacher.getByRole('textbox', { name: /Accepted answers/ }).fill('photosynthesis');
  await teacher.getByTestId('quiz-start').click();
  await teacher.getByRole('button', { name: 'Let phones answer' }).click();
  const code = (await teacher.getByTestId('join-code').textContent())!.replace(' ', '');
  await teacher.keyboard.press('Escape');

  const sims = ['Photosynthesis', 'photosynthesis ', 'respiration'].map((text, i) => {
    const channel = new ClassChannel();
    const sync = new SyncConnection(
      channel.doc,
      { code: classRoom(code), role: 'guest', server: 'ws://localhost:1234' },
      { WebSocketPolyfill: WebSocket, broadcastChannel: false },
    );
    return { channel, sync, text, i };
  });
  try {
    await Promise.all(sims.map((s) => s.sync.whenSynced));
    await expect.poll(() => sims.every((s) => s.channel.activity()?.kind === 'fill')).toBe(true);
    sims.forEach((s) => s.channel.submit(`f${s.i}`, { name: `S${s.i}`, at: 1, text: s.text }));
    const card = teacher.getByTestId('activity-card');
    await expect(card.getByTestId('answered-count')).toContainText('3 answered');
    await card.getByRole('button', { name: 'Show results' }).click();
    await card.getByRole('button', { name: 'Show the answer' }).click();
    const groups = card.getByTestId('fill-groups').locator('li');
    await expect(groups).toHaveCount(2);
    await expect(groups.first()).toHaveClass('is-correct');
    await expect(groups.first()).toContainText('2');
  } finally {
    sims.forEach((s) => s.sync.destroy());
  }
});
