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

test('in-progress edits are auto-saved after a short delay', () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine, { saveDelay: 300 });
  const el = { id: 'live', version: 1 };
  engine.userEdit({ elements: [el], files: {} }, false);
  engine.userEdit({ elements: [{ ...el, version: 2 }], files: {} }, false);
  expect(store.getPageScene(session.currentPageId).elements).toHaveLength(0);
  vi.advanceTimersByTime(300);
  expect(store.getPageScene(session.currentPageId).elements).toHaveLength(1);
});

test('each finished stroke is saved at once and is its own undo step', () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine, { saveDelay: 300 });
  engine.userDraws();
  engine.userDraws();
  expect(store.getPageScene(session.currentPageId).elements).toHaveLength(2);
  expect(session.history.undoDepth).toBe(2);
  session.undo();
  expect(engine.scene.elements).toHaveLength(1);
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

describe('undo and redo', () => {
  test('undo removes the last change and redo brings it back', () => {
    const store = new BoardStore();
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(store, engine);
    engine.userDraws();
    session.flush();
    engine.userDraws();
    expect(session.getState().canUndo).toBe(true);
    session.undo();
    expect(engine.scene.elements).toHaveLength(1);
    expect(store.getPageScene(session.currentPageId).elements).toHaveLength(1);
    session.undo();
    expect(engine.scene.elements).toHaveLength(0);
    expect(session.getState().canUndo).toBe(false);
    session.redo();
    session.redo();
    expect(engine.scene.elements).toHaveLength(2);
    expect(session.getState().canRedo).toBe(false);
  });

  test('undo goes back to the page where the change was made', () => {
    const store = new BoardStore();
    store.ensureFirstPage();
    store.addPage();
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(store, engine);
    const first = session.currentPageId;
    engine.userDraws();
    session.nextPage(); // navigating is not an undo step
    session.undo();
    expect(session.currentPageId).toBe(first);
    expect(engine.scene.elements).toHaveLength(0);
  });

  test('adding a page is undone before the drawing made before it', () => {
    const store = new BoardStore();
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(store, engine);
    const first = session.currentPageId;
    engine.userDraws();
    session.addPage();
    session.undo();
    expect(store.pageIds()).toEqual([first]);
    expect(engine.scene.elements).toHaveLength(1);
    session.undo();
    expect(engine.scene.elements).toHaveLength(0);
  });

  test('a save with no real change adds no history', () => {
    const store = new BoardStore();
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(store, engine);
    const el = engine.userDraws();
    session.flush();
    engine.userEdit({ elements: [el], files: {} });
    session.flush();
    expect(session.history.undoDepth).toBe(1);
  });
});

test('strokes drawn before storage finished loading are kept', () => {
  const store = new BoardStore();
  const pageId = store.ensureFirstPage();
  store.setPageScene(pageId, { elements: [{ id: 'old', version: 1, index: 'a0' }], files: {} });
  const engine = new FakeCanvasEngine();
  engine.userDraws({ id: 'early', index: 'a1' }); // drawn before the session existed
  new BoardSession(store, engine);
  expect(engine.scene.elements.map((e) => e.id)).toEqual(['old', 'early']);
  expect(store.getPageScene(pageId).elements.map((e) => e.id)).toEqual(['old', 'early']);
});

describe('page operations can be undone; deleted pages can be recovered', () => {
  function setup(pages = 3) {
    const store = new BoardStore();
    store.ensureFirstPage();
    for (let i = 1; i < pages; i++) store.addPage();
    const engine = new FakeCanvasEngine();
    const session = new BoardSession(store, engine);
    return { store, engine, session };
  }

  test('undo/redo delete page restores it in place with its drawing', () => {
    const { store, engine, session } = setup();
    const [a, b, c] = store.pageIds();
    session.goToPage(b);
    engine.userDraws();
    session.deletePage();
    expect(store.pageIds()).toEqual([a, c]);
    session.undo();
    expect(store.pageIds()).toEqual([a, b, c]);
    expect(session.currentPageId).toBe(b);
    expect(engine.scene.elements).toHaveLength(1);
    session.redo();
    expect(store.pageIds()).toEqual([a, c]);
  });

  test('undo delete of the only page removes the blank replacement', () => {
    const { store, engine, session } = setup(1);
    const [a] = store.pageIds();
    engine.userDraws();
    session.deletePage();
    expect(store.pageCount()).toBe(1);
    session.undo();
    expect(store.pageIds()).toEqual([a]);
    expect(engine.scene.elements).toHaveLength(1);
  });

  test('delete all other pages keeps one, and one undo brings the rest back in place', () => {
    const { store, engine, session } = setup(4);
    const [a, b, c, d] = store.pageIds();
    session.goToPage(a);
    engine.userDraws();
    session.goToPage(d);
    engine.userDraws();
    expect(session.deleteOtherPages(c)).toBe(3);
    expect(store.pageIds()).toEqual([c]);
    expect(session.currentPageId).toBe(c);
    // Pages with work on them can be recovered later too
    expect(store.deletedPageIds()).toEqual(expect.arrayContaining([a, d]));
    session.undo();
    expect(store.pageIds()).toEqual([a, b, c, d]);
    expect(session.currentPageId).toBe(d);
    expect(engine.scene.elements).toHaveLength(1);
    session.redo();
    expect(store.pageIds()).toEqual([c]);
    expect(session.currentPageId).toBe(c);
  });

  test('restore all brings deleted pages back to their places in one undo step', () => {
    const { store, engine, session } = setup(5);
    const [a, b, c, d, e] = store.pageIds();
    for (const id of [a, b, d, e]) {
      session.goToPage(id);
      engine.userDraws();
    }
    session.deletePage(b); // deleted on its own, earlier
    session.deleteOtherPages(c);
    expect(store.pageIds()).toEqual([c]);
    expect(session.restorePages()).toBe(4);
    expect(store.pageIds()).toEqual([a, b, c, d, e]);
    expect(session.currentPageId).toBe(c);
    expect(store.deletedPageIds()).toEqual([]);
    session.undo();
    expect(store.pageIds()).toEqual([c]);
    expect(store.deletedPageIds()).toHaveLength(4);
    session.redo();
    expect(store.pageIds()).toEqual([a, b, c, d, e]);
    expect(session.restorePages()).toBe(0);
  });

  test('delete all other pages does nothing with one page', () => {
    const { store, session } = setup(1);
    const [a] = store.pageIds();
    expect(session.deleteOtherPages()).toBe(0);
    expect(store.pageIds()).toEqual([a]);
    expect(session.getState().canUndo).toBe(false);
  });

  test('undo/redo duplicate and move', () => {
    const { store, session } = setup(2);
    const [a, b] = store.pageIds();
    const copy = session.duplicatePage(a);
    expect(store.pageIds()).toEqual([a, copy, b]);
    session.undo();
    expect(store.pageIds()).toEqual([a, b]);
    session.redo();
    expect(store.pageIds()).toEqual([a, copy, b]);
    session.movePage(a, 2);
    expect(store.pageIds()).toEqual([copy, b, a]);
    session.undo();
    expect(store.pageIds()).toEqual([a, copy, b]);
    session.redo();
    expect(store.pageIds()).toEqual([copy, b, a]);
  });

  test('a deleted page can be restored later from "Recently deleted"', () => {
    const { store, engine, session } = setup();
    const [a, b, c] = store.pageIds();
    session.goToPage(b);
    engine.userDraws();
    session.deletePage();
    session.goToPage(c);
    engine.userDraws(); // more work after the delete
    expect(store.deletedPageIds()).toEqual([b]);
    session.restorePage(b);
    expect(store.pageIds()).toEqual([a, b, c]);
    expect(session.currentPageId).toBe(b);
    expect(engine.scene.elements).toHaveLength(1);
    expect(store.deletedPageIds()).toEqual([]);
    session.undo(); // undo the restore
    expect(store.pageIds()).toEqual([a, c]);
  });

  test('100 undo steps work across pages', () => {
    const { store, engine, session } = setup(2);
    const [a, b] = store.pageIds();
    for (let i = 0; i < 105; i++) {
      session.goToPage(i % 2 ? b : a);
      engine.userDraws();
    }
    for (let i = 0; i < 100; i++) session.undo();
    const left = store.getPageScene(a).elements.length + store.getPageScene(b).elements.length;
    expect(left).toBe(5);
    for (let i = 0; i < 100; i++) session.redo();
    expect(store.getPageScene(a).elements.length + store.getPageScene(b).elements.length).toBe(105);
  });

  test('old deleted pages are purged', () => {
    const { store, session } = setup();
    const [, b] = store.pageIds();
    store.setPageScene(b, { elements: [{ id: 'x', version: 1 }], files: {} });
    session.deletePage(b);
    expect(store.purgeDeletedBefore(Date.now() - 1000)).toBe(0);
    expect(store.purgeDeletedBefore(Date.now() + 1)).toBe(1);
    expect(store.getPage(b)).toBeUndefined();
  });
});

test('opening a board file replaces all pages; Undo brings the old board back', () => {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  engine.userDraws({ id: 'old1' });
  session.addPage();
  engine.userDraws({ id: 'old2' });
  const before = session.allPageScenes();
  const oldIds = session.getState().pageIds;

  const fileScenes = [
    { elements: [{ id: 'f1', version: 1, index: 'a0' }], files: {} },
    { elements: [{ id: 'f2', version: 1, index: 'a0' }], files: {} },
    { elements: [{ id: 'f3', version: 1, index: 'a0' }], files: {} },
  ];
  session.replaceAllPages(fileScenes);
  expect(session.allPageScenes()).toEqual(fileScenes);
  expect(session.getState().currentIndex).toBe(0);
  expect(engine.scene.elements.map((e) => e.id)).toEqual(['f1']);
  // The old pages are recoverable from "Recently deleted".
  expect(store.deletedPageIds().sort()).toEqual([...oldIds].sort());

  session.undo();
  expect(session.getState().pageIds).toEqual(oldIds);
  expect(session.allPageScenes()).toEqual(before);

  session.redo();
  expect(session.allPageScenes()).toEqual(fileScenes);
});
