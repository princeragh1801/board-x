import { BoardSession } from './BoardSession';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('loads the stored page into the engine on start', () => {
  const store = new BoardStore();
  const pageId = store.ensureFirstPage();
  store.setPageScene(pageId, { elements: [{ id: 'a', version: 1 }], files: {} });
  const engine = new FakeCanvasEngine();
  new BoardSession(store, engine);
  expect(engine.scene.elements.map((e) => e.id)).toEqual(['a']);
});

test('auto-saves edits after a short delay', () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine, { saveDelay: 300 });
  engine.userDraws();
  engine.userDraws();
  expect(store.getPageScene(session.currentPageId).elements).toHaveLength(0);
  vi.advanceTimersByTime(300);
  expect(store.getPageScene(session.currentPageId).elements).toHaveLength(2);
});

test('flush and dispose save immediately', () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  engine.userDraws();
  session.dispose();
  expect(store.getPageScene(session.currentPageId).elements).toHaveLength(1);
});

test('remote changes are loaded into the engine', () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  store.setPageScene(
    session.currentPageId,
    { elements: [{ id: 'r', version: 1 }], files: {} },
    'remote',
  );
  expect(engine.scene.elements.map((e) => e.id)).toEqual(['r']);
});
