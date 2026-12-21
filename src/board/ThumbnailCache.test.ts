import { ThumbnailCache } from './ThumbnailCache';
import { BoardStore } from '../storage/BoardStore';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const store = new BoardStore();
  const pageId = store.ensureFirstPage();
  const engine = new FakeCanvasEngine();
  const exportSpy = vi.spyOn(engine, 'exportPng');
  let n = 0;
  const revoked: string[] = [];
  const cache = new ThumbnailCache(
    store,
    engine,
    () => `blob:${++n}`,
    (u) => revoked.push(u),
  );
  return { store, pageId, engine, exportSpy, cache, revoked };
}

test('empty pages get a blank thumbnail without rendering', async () => {
  const { pageId, cache, exportSpy } = setup();
  expect(cache.get(pageId)).toBeNull();
  await flush();
  expect(cache.get(pageId)).toBe('');
  expect(exportSpy).not.toHaveBeenCalled();
});

test('renders once per page version and re-renders after a change', async () => {
  const { store, pageId, cache, exportSpy, revoked } = setup();
  store.setPageScene(pageId, { elements: [{ id: 'a', version: 1 }], files: {} });
  const updates = vi.fn();
  cache.onUpdate(updates);
  cache.get(pageId);
  await flush();
  expect(cache.get(pageId)).toBe('blob:1');
  cache.get(pageId);
  await flush();
  expect(exportSpy).toHaveBeenCalledTimes(1);
  expect(exportSpy.mock.calls[0][1]).toEqual({ maxSize: 160 });

  store.setPageScene(pageId, { elements: [{ id: 'a', version: 2 }], files: {} });
  expect(cache.get(pageId)).toBe('blob:1'); // stale until re-rendered
  await flush();
  expect(cache.get(pageId)).toBe('blob:2');
  expect(revoked).toEqual(['blob:1']);
  expect(updates).toHaveBeenCalledTimes(2);
});
