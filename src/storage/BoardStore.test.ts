import * as Y from 'yjs';
import { BoardStore } from './BoardStore';
import type { SceneElement } from '../canvas/types';

const el = (id: string, version = 1, index = id): SceneElement => ({
  id,
  version,
  index,
  type: 'x',
});

test('ensureFirstPage creates exactly one page', () => {
  const store = new BoardStore();
  const id = store.ensureFirstPage();
  expect(store.ensureFirstPage()).toBe(id);
  expect(store.pageIds()).toEqual([id]);
});

test('stores and returns a scene in z-order', () => {
  const store = new BoardStore();
  const id = store.ensureFirstPage();
  store.setPageScene(id, { elements: [el('b'), el('a'), el('c')], files: { f1: { id: 'f1' } } });
  const scene = store.getPageScene(id);
  expect(scene.elements.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  expect(scene.files).toEqual({ f1: { id: 'f1' } });
});

test('only changed elements are written', () => {
  const store = new BoardStore();
  const id = store.ensureFirstPage();
  store.setPageScene(id, { elements: [el('a'), el('b')], files: {} });
  const updates: Uint8Array[] = [];
  store.doc.on('update', (u: Uint8Array) => updates.push(u));
  store.setPageScene(id, { elements: [el('a'), el('b')], files: {} });
  expect(updates).toHaveLength(0);
  store.setPageScene(id, { elements: [el('a', 2), el('b')], files: {} });
  expect(updates).toHaveLength(1);
});

test('removed elements and files are deleted', () => {
  const store = new BoardStore();
  const id = store.ensureFirstPage();
  store.setPageScene(id, { elements: [el('a'), el('b')], files: { f: {} } });
  store.setPageScene(id, { elements: [el('b')], files: {} });
  expect(store.getPageScene(id)).toEqual({ elements: [el('b')], files: {} });
});

test('concurrent edits from two devices merge', () => {
  const a = new BoardStore();
  const pageId = a.ensureFirstPage();
  const b = new BoardStore(new Y.Doc());
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
  a.setPageScene(pageId, { elements: [el('fromA')], files: {} });
  b.setPageScene(pageId, { elements: [el('fromB')], files: {} });
  // A device's write only deletes elements it knew about, so both strokes survive the merge.
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc));
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc));
  expect(a.getPageScene(pageId).elements.map((e) => e.id)).toEqual(['fromA', 'fromB']);
  expect(b.getPageScene(pageId)).toEqual(a.getPageScene(pageId));
});

test('observePage ignores local writes and reports remote ones', () => {
  const store = new BoardStore();
  const id = store.ensureFirstPage();
  const cb = vi.fn();
  store.observePage(id, cb);
  store.setPageScene(id, { elements: [el('a')], files: {} });
  expect(cb).not.toHaveBeenCalled();
  store.setPageScene(id, { elements: [el('a'), el('b')], files: {} }, 'remote');
  expect(cb).toHaveBeenCalledTimes(1);
});

describe('pages', () => {
  function storeWith(n: number) {
    const store = new BoardStore();
    store.ensureFirstPage();
    for (let i = 1; i < n; i++) store.addPage();
    return store;
  }

  test('addPage inserts at an index', () => {
    const store = storeWith(2);
    const [a, b] = store.pageIds();
    const c = store.addPage(1);
    expect(store.pageIds()).toEqual([a, c, b]);
  });

  test('duplicatePage copies content right after the original', () => {
    const store = storeWith(2);
    const [a, b] = store.pageIds();
    store.setPageScene(a, { elements: [el('x')], files: { f: { id: 'f' } } });
    const copy = store.duplicatePage(a);
    expect(store.pageIds()).toEqual([a, copy, b]);
    expect(store.getPageScene(copy)).toEqual(store.getPageScene(a));
  });

  test('movePage reorders without touching content', () => {
    const store = storeWith(3);
    const [a, b, c] = store.pageIds();
    store.setPageScene(a, { elements: [el('x')], files: {} });
    store.movePage(a, 2);
    expect(store.pageIds()).toEqual([b, c, a]);
    store.movePage(a, 0);
    expect(store.pageIds()).toEqual([a, b, c]);
    store.movePage(c, 99);
    expect(store.pageIds()).toEqual([a, b, c]);
    expect(store.getPageScene(a).elements).toHaveLength(1);
  });

  test('deletePage keeps the content so it can be restored', () => {
    const store = storeWith(3);
    const [a, b, c] = store.pageIds();
    store.setPageScene(b, { elements: [el('x')], files: {} });
    store.deletePage(b);
    expect(store.pageIds()).toEqual([a, c]);
    expect(store.deletedPageIds()).toEqual([b]);
    store.restorePage(b, 1);
    expect(store.pageIds()).toEqual([a, b, c]);
    expect(store.getPageScene(b).elements).toHaveLength(1);
    expect(store.deletedPageIds()).toEqual([]);
  });

  test('deleting the only page leaves a fresh empty page', () => {
    const store = storeWith(1);
    const [a] = store.pageIds();
    store.setPageScene(a, { elements: [el('x')], files: {} });
    store.deletePage(a);
    expect(store.pageCount()).toBe(1);
    expect(store.pageIds()[0]).not.toBe(a);
    expect(store.getPageScene(store.pageIds()[0]).elements).toHaveLength(0);
  });

  test('pageVersion changes when content changes', () => {
    const store = storeWith(1);
    const [a] = store.pageIds();
    const v0 = store.pageVersion(a);
    store.setPageScene(a, { elements: [el('x')], files: {} });
    const v1 = store.pageVersion(a);
    store.setPageScene(a, { elements: [el('x', 2)], files: {} });
    expect(new Set([v0, v1, store.pageVersion(a)]).size).toBe(3);
  });

  test('observers report page order and content changes', () => {
    const store = storeWith(2);
    const order = vi.fn();
    const content = vi.fn();
    store.observePageOrder(order);
    store.observeAllPages(content);
    store.addPage();
    expect(order).toHaveBeenCalledTimes(1);
    const [a] = store.pageIds();
    store.setPageScene(a, { elements: [el('x')], files: {} });
    expect(content).toHaveBeenLastCalledWith(new Set([a]));
  });
});

test('applySceneChanges writes only what changed and leaves other edits alone', () => {
  const store = new BoardStore();
  const page = store.ensureFirstPage();
  const img = { id: 'img', version: 1, fileId: 'f1' };
  store.setPageScene(page, {
    elements: [{ id: 'a', version: 1 }, img],
    files: { f1: { id: 'f1' } },
  });
  const from = store.getPageScene(page);
  // Meanwhile another device adds a stroke and a second image using the same file
  store.setPageScene(
    page,
    {
      elements: [
        ...from.elements,
        { id: 'b', version: 1 },
        { id: 'img2', version: 1, fileId: 'f1' },
      ],
      files: from.files,
    },
    'remote',
  );
  // This device moves `a` and deletes its image
  store.applySceneChanges(page, from, { elements: [{ id: 'a', version: 2 }], files: {} });
  const now = store.getPageScene(page);
  expect(now.elements.map((e) => [e.id, e.version])).toEqual(
    expect.arrayContaining([
      ['a', 2],
      ['b', 1],
      ['img2', 1],
    ]),
  );
  expect(now.elements.map((e) => e.id)).not.toContain('img');
  expect(now.files).toHaveProperty('f1'); // still used by the other image
});
