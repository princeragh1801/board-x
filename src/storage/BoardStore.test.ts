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
