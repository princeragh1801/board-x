import 'fake-indexeddb/auto';
import * as Y from 'yjs';
import { BoardStore } from './BoardStore';
import { persistToIndexedDb } from './persistence';

test('a board survives closing and reopening (reload)', async () => {
  const first = new BoardStore(new Y.Doc());
  const p1 = persistToIndexedDb(first.doc, 'test-board');
  await p1.ready;
  const pageId = first.ensureFirstPage();
  first.setPageScene(pageId, { elements: [{ id: 's1', version: 1, index: 'a0' }], files: {} });
  // y-indexeddb writes updates asynchronously
  await new Promise((r) => setTimeout(r, 50));
  await p1.destroy();

  const second = new BoardStore(new Y.Doc());
  const p2 = persistToIndexedDb(second.doc, 'test-board');
  await p2.ready;
  expect(second.pageIds()).toEqual([pageId]);
  expect(second.getPageScene(pageId).elements.map((e) => e.id)).toEqual(['s1']);
  await p2.destroy();
});
