import * as Y from 'yjs';
import { BoardSession } from './BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Two devices whose documents exchange every update, as the sync server does. */
function twoDevices() {
  const a = new BoardStore();
  a.ensureFirstPage();
  const b = new BoardStore();
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc), 'sync');
  a.doc.on('update', (u: Uint8Array, origin: unknown) => {
    if (origin !== 'sync') Y.applyUpdate(b.doc, u, 'sync');
  });
  b.doc.on('update', (u: Uint8Array, origin: unknown) => {
    if (origin !== 'sync') Y.applyUpdate(a.doc, u, 'sync');
  });
  const engineA = new FakeCanvasEngine();
  const engineB = new FakeCanvasEngine();
  const sessionA = new BoardSession(a, engineA, { saveDelay: 300 });
  const sessionB = new BoardSession(b, engineB, { saveDelay: 300 });
  return { a, b, engineA, engineB, sessionA, sessionB };
}

const ids = (engine: FakeCanvasEngine) => engine.scene.elements.map((e) => e.id).sort();

test('strokes drawn on either device show on both', () => {
  const { engineA, engineB } = twoDevices();
  const s1 = engineA.userDraws();
  const s2 = engineB.userDraws();
  expect(ids(engineA)).toEqual([s1.id, s2.id].sort());
  expect(ids(engineB)).toEqual([s1.id, s2.id].sort());
});

test('a stroke from another device that arrives mid-stroke is kept and shown when it ends', () => {
  const { a, engineA, engineB, sessionA } = twoDevices();
  const mine = { id: 'mine', version: 1, index: 'b0' };
  engineA.userEdit({ elements: [mine], files: {} }, false); // pen still down on device A
  const theirs = engineB.userDraws();
  expect(ids(engineA)).toEqual(['mine']); // the line being drawn isn't disturbed

  vi.advanceTimersByTime(300); // auto-save while the pen is still down
  expect(
    a
      .getPageScene(sessionA.currentPageId)
      .elements.map((e) => e.id)
      .sort(),
  ).toEqual(['mine', theirs.id].sort());
  expect(ids(engineA)).toEqual(['mine']);

  engineA.userEdit({ elements: [{ ...mine, version: 2 }], files: {} }, true); // pen up
  expect(ids(engineA)).toEqual(['mine', theirs.id].sort());
  expect(ids(engineB)).toEqual(['mine', theirs.id].sort());
});

test('undo takes back only your own change, not what others drew since', () => {
  const { engineA, engineB, sessionA } = twoDevices();
  const mine = engineA.userDraws();
  const theirs = engineB.userDraws();
  sessionA.undo();
  expect(ids(engineA)).toEqual([theirs.id]);
  expect(ids(engineB)).toEqual([theirs.id]);
  sessionA.redo();
  expect(ids(engineB)).toEqual([mine.id, theirs.id].sort());
});

test('erasing on one device removes just that stroke everywhere', () => {
  const { engineA, engineB } = twoDevices();
  const first = engineA.userDraws();
  const second = engineB.userDraws();
  engineB.deleteElements([first.id]);
  expect(ids(engineA)).toEqual([second.id]);
  expect(ids(engineB)).toEqual([second.id]);
});

test('pages added on one device appear on the other', () => {
  const { sessionA, sessionB } = twoDevices();
  sessionA.addPage();
  expect(sessionB.getState().pageIds).toEqual(sessionA.getState().pageIds);
  expect(sessionB.getState().pageIds).toHaveLength(2);
});
