// @vitest-environment node
import { afterEach, beforeEach, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { createSyncServer, roomFromPath, type SyncServer } from './syncServer';
import { BoardStore } from '../src/storage/BoardStore';
import { SyncConnection } from '../src/sync/SyncConnection';
import type { LiveRoom } from '../src/sync/room';

let server: SyncServer;
let port: number;
const open: SyncConnection[] = [];

beforeEach(async () => {
  server = createSyncServer({ port: 0, emptyRoomTtl: 50 });
  port = await server.ready;
});

afterEach(async () => {
  open.splice(0).forEach((c) => c.destroy());
  await server.close();
});

async function waitFor(check: () => boolean, ms = 4000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

function device(role: LiveRoom['role'], code = 'K7P4QX') {
  const store = new BoardStore();
  const sync = new SyncConnection(
    store.doc,
    { code, role, server: `ws://localhost:${port}` },
    { WebSocketPolyfill: WebSocket, broadcastChannel: false },
  );
  open.push(sync);
  return { store, sync };
}

const elementIds = (store: BoardStore) =>
  store
    .getPageScene(store.pageIds()[0])
    .elements.map((e) => e.id)
    .sort();

function draw(store: BoardStore, id: string) {
  const page = store.pageIds()[0];
  const scene = store.getPageScene(page);
  store.setPageScene(page, { ...scene, elements: [...scene.elements, { id, version: 1 }] });
}

test('room names come from the path, in capitals', () => {
  expect(roomFromPath('/k7p4qx')).toBe('K7P4QX');
  expect(roomFromPath('/sync/K7P4QX?x=1')).toBe('K7P4QX');
  expect(roomFromPath('/')).toBeNull();
  expect(roomFromPath('/../etc')).toBeNull();
});

test('a student who joins gets the board, and both see each other’s ink live', async () => {
  const teacher = device('host');
  teacher.store.ensureFirstPage();
  draw(teacher.store, 't1');
  await teacher.sync.whenSynced;

  const student = device('guest');
  await student.sync.whenSynced;
  expect(student.store.pageIds()).toEqual(teacher.store.pageIds());
  expect(elementIds(student.store)).toEqual(['t1']);

  draw(student.store, 's1');
  await waitFor(() => elementIds(teacher.store).includes('s1'));
  await waitFor(() => teacher.sync.getState().others === 1);
  expect(teacher.sync.getState().status).toBe('live');
  expect(student.sync.getState()).toEqual({ status: 'live', others: 1 });
});

test('edits made while offline are merged when the device reconnects', async () => {
  const teacher = device('host');
  teacher.store.ensureFirstPage();
  await teacher.sync.whenSynced;
  const student = device('guest');
  await student.sync.whenSynced;

  student.sync.provider.disconnect();
  await waitFor(() => student.sync.getState().status === 'offline');
  draw(student.store, 'offline-student');
  draw(teacher.store, 'while-away');
  expect(elementIds(teacher.store)).not.toContain('offline-student');

  student.sync.provider.connect();
  const all = ['offline-student', 'while-away'];
  await waitFor(() => elementIds(teacher.store).join() === all.join());
  await waitFor(() => elementIds(student.store).join() === all.join());
  expect(student.sync.getState().status).toBe('live');
});

test('both devices recover by themselves after the server restarts', async () => {
  const teacher = device('host');
  teacher.store.ensureFirstPage();
  await teacher.sync.whenSynced;
  const student = device('guest');
  await student.sync.whenSynced;

  await server.close();
  await waitFor(() => teacher.sync.getState().status === 'offline');
  draw(teacher.store, 'a');
  draw(student.store, 'b');

  server = createSyncServer({ port, emptyRoomTtl: 50 });
  await server.ready;
  await waitFor(() => elementIds(teacher.store).join() === 'a,b', 10_000);
  await waitFor(() => elementIds(student.store).join() === 'a,b', 10_000);
}, 15_000);

test('rooms are separate, and an empty room is cleared after a while', async () => {
  const one = device('host', 'AAAAAA');
  one.store.ensureFirstPage();
  draw(one.store, 'only-in-A');
  await one.sync.whenSynced;
  const other = device('guest', 'BBBBBB');
  await other.sync.whenSynced;
  expect(other.store.pageIds()).toEqual([]);

  expect(server.rooms.size).toBe(2);
  one.sync.destroy();
  other.sync.destroy();
  await waitFor(() => server.rooms.size === 0);
});

test('the health check answers over HTTP', async () => {
  const res = await fetch(`http://localhost:${port}/health`);
  expect(await res.json()).toEqual({ ok: true, rooms: 0 });
});
