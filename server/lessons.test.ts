// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSyncServer, type SyncServer } from './syncServer';
import { packLesson, unpackLesson, newLessonId } from '../src/replay/lesson';
import { downloadLesson, uploadLesson } from '../src/replay/share';
import { TimelineRecorder } from '../src/replay/timeline';

let server: SyncServer;
let url: string;
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'boardx-lessons-test-'));
  server = createSyncServer({ port: 0, lessonDir: dir });
  url = `ws://localhost:${await server.ready}`;
});

afterEach(async () => {
  await server.close();
  await rm(dir, { recursive: true, force: true });
});

test('a lesson uploads and downloads unchanged, with its voice', async () => {
  const rec = new TimelineRecorder();
  rec.capture(
    'p1',
    { elements: [{ id: 'a', version: 1, type: 'freedraw', points: [[0, 0]] }], files: {} },
    0,
  );
  const lesson = {
    id: newLessonId(),
    title: 'Newton’s laws',
    createdAt: 1,
    duration: 5000,
    timeline: rec.finish(5000),
    audio: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }),
  };
  const id = await uploadLesson(await packLesson(lesson), url);
  expect(id).toMatch(/^[a-z0-9]{12}$/);
  const back = unpackLesson(await downloadLesson(id, url));
  expect(back.title).toBe('Newton’s laws');
  expect(back.timeline).toEqual(lesson.timeline);
  expect(new Uint8Array(await back.audio!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  expect(back.audio!.type).toBe('audio/webm');
});

test('refuses files that are not lessons, unknown ids and odd paths', async () => {
  const http = url.replace('ws', 'http');
  const bad = await fetch(`${http}/lessons`, { method: 'POST', body: 'hello' });
  expect(bad.status).toBe(400);
  expect((await fetch(`${http}/lessons/abcdefghijkm`)).status).toBe(404);
  expect((await fetch(`${http}/lessons/../../etc`)).status).toBe(404);
  const pre = await fetch(`${http}/lessons`, { method: 'OPTIONS' });
  expect(pre.status).toBe(204);
  expect(pre.headers.get('access-control-allow-origin')).toBe('*');
  await expect(downloadLesson('abcdefghijkm', url)).rejects.toThrow('404');
});

test('refuses lessons over the size limit', async () => {
  await server.close();
  const { createLessonShare } = await import('./lessonShare');
  const http = await import('node:http');
  const handler = createLessonShare({ dir, maxBytes: 100 });
  const small = http.createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => small.listen(0, r));
  const port = (small.address() as { port: number }).port;
  const res = await fetch(`http://localhost:${port}/lessons`, {
    method: 'POST',
    body: new Uint8Array(1000),
  }).catch(() => null);
  expect(res === null || res.status === 413).toBe(true);
  small.close();
  server = createSyncServer({ port: 0, lessonDir: dir });
  await server.ready;
});
