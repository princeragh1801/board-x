// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { createSyncServer, type SyncServer } from './syncServer';
import { SyncConnection } from '../src/sync/SyncConnection';
import { ClassChannel, classRoom } from '../src/tools/quiz/ClassChannel';
import { tally } from '../src/tools/quiz/model';

let server: SyncServer;
let port: number;
const open: SyncConnection[] = [];

beforeEach(async () => {
  server = createSyncServer({ port: 0 });
  port = await server.ready;
});

afterEach(async () => {
  open.splice(0).forEach((c) => c.destroy());
  await server.close();
});

async function waitFor(check: () => boolean, ms = 10_000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

function join(role: 'host' | 'guest') {
  const channel = new ClassChannel();
  const sync = new SyncConnection(
    channel.doc,
    { code: classRoom('K7P4QX'), role, server: `ws://localhost:${port}` },
    { WebSocketPolyfill: WebSocket, broadcastChannel: false },
  );
  open.push(sync);
  return { channel, sync };
}

test('40 students answer a question at the same moment and every answer is counted', async () => {
  const teacher = join('host');
  await teacher.sync.whenSynced;
  const students = Array.from({ length: 40 }, () => join('guest'));
  await Promise.all(students.map((s) => s.sync.whenSynced));

  const activity = teacher.channel.start({
    kind: 'mcq',
    question: 'Which planet is closest to the Sun?',
    options: ['Venus', 'Mercury', 'Mars', 'Earth'],
  });
  await waitFor(() => students.every((s) => s.channel.activity()?.id === activity.id));
  expect(students[0].channel.activity()?.correct).toBeUndefined(); // no answer key leaks

  // Everyone taps at once: student i picks option i % 4
  students.forEach((s, i) => {
    expect(
      s.channel.submit(`student-${i}`, { name: `Student ${i}`, at: Date.now(), choice: i % 4 }),
    ).toBe(true);
  });

  await waitFor(() => Object.keys(teacher.channel.answers(activity.id)).length === 40);
  const results = tally(activity, 1, Object.values(teacher.channel.answers(activity.id)));
  expect(results.answered).toBe(40);
  expect(results.counts).toEqual([10, 10, 10, 10]);
  expect(results.correct).toBe(10);

  // A student changes their mind before the question closes; then it closes
  students[0].channel.submit('student-0', { name: 'Student 0', at: Date.now(), choice: 1 });
  await waitFor(() => teacher.channel.answerOf(activity.id, 'student-0')?.choice === 1);
  teacher.channel.close();
  await waitFor(() => students.every((s) => s.channel.activity()?.state === 'closed'));
  expect(students[5].channel.submit('student-5', { name: 'Student 5', at: 0, choice: 2 })).toBe(
    false,
  );

  // Revealing sends the key to everyone
  teacher.channel.reveal(1);
  await waitFor(() => students.every((s) => s.channel.activity()?.correct === 1));
}, 30_000);
