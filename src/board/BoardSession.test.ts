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

describe('page navigation', () => {
  function setup(pages = 3) {
    const store = new BoardStore();
    store.ensureFirstPage();
    for (let i = 1; i < pages; i++) store.addPage();
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(store, engine);
    return { store, engine, session };
  }

  test('switching pages saves the current page and loads the next', () => {
    const { store, engine, session } = setup();
    const [a, b] = store.pageIds();
    engine.userDraws();
    session.nextPage();
    expect(session.currentPageId).toBe(b);
    expect(store.getPageScene(a).elements).toHaveLength(1);
    expect(engine.scene.elements).toHaveLength(0);
    session.previousPage();
    expect(engine.scene.elements).toHaveLength(1);
  });

  test('next/previous stop at the ends', () => {
    const { store, session } = setup(2);
    session.previousPage();
    expect(session.getState().currentIndex).toBe(0);
    session.goToIndex(1);
    session.nextPage();
    expect(session.currentPageId).toBe(store.pageIds()[1]);
  });

  test('addPage inserts after the current page and opens it', () => {
    const { store, session } = setup(2);
    const id = session.addPage();
    expect(store.pageIds()[1]).toBe(id);
    expect(session.currentPageId).toBe(id);
  });

  test('duplicatePage opens the copy with the same drawing', () => {
    const { engine, session } = setup(1);
    engine.userDraws();
    const copy = session.duplicatePage();
    expect(session.currentPageId).toBe(copy);
    expect(engine.scene.elements).toHaveLength(1);
  });

  test('deleting the current page opens its neighbour', () => {
    const { store, session } = setup(3);
    const [, b, c] = store.pageIds();
    session.goToPage(b);
    session.deletePage();
    expect(session.currentPageId).toBe(c);
    session.deletePage();
    expect(session.getState().pageIds).toHaveLength(1);
    expect(session.getState().currentIndex).toBe(0);
  });

  test('subscribers are told about page changes; state is stable between changes', () => {
    const { session } = setup(2);
    const cb = vi.fn();
    session.subscribe(cb);
    const s1 = session.getState();
    expect(session.getState()).toBe(s1);
    session.nextPage();
    expect(cb).toHaveBeenCalled();
    expect(session.getState()).not.toBe(s1);
    expect(session.getState().currentIndex).toBe(1);
  });

  test('moving a page keeps the current page open', () => {
    const { store, session } = setup(3);
    const [a] = store.pageIds();
    session.movePage(a, 2);
    expect(session.currentPageId).toBe(a);
    expect(session.getState().currentIndex).toBe(2);
  });

  test('50 pages switch quickly', () => {
    const { store, engine, session } = setup(50);
    for (let i = 0; i < 50; i++) {
      session.goToIndex(i);
      for (let k = 0; k < 20; k++) engine.userDraws();
    }
    session.flush();
    const start = performance.now();
    for (let round = 0; round < 3; round++) for (let i = 0; i < 50; i++) session.goToIndex(i);
    const perSwitch = (performance.now() - start) / 150;
    expect(store.getPageScene(store.pageIds()[49]).elements).toHaveLength(20);
    expect(perSwitch).toBeLessThan(16);
  });
});
