import { History } from './History';

const entry = (n: number) => ({
  kind: 'scene' as const,
  pageId: 'p',
  before: { elements: [{ id: `${n}` }], files: {} },
  after: { elements: [], files: {} },
});

test('undo then redo returns the same entry', () => {
  const h = new History();
  h.push(entry(1));
  const e = h.takeUndo();
  expect(h.canUndo()).toBe(false);
  expect(h.canRedo()).toBe(true);
  expect(h.takeRedo()).toBe(e);
});

test('a new change clears redo', () => {
  const h = new History();
  h.push(entry(1));
  h.takeUndo();
  h.push(entry(2));
  expect(h.canRedo()).toBe(false);
});

test('keeps at most the limit', () => {
  const h = new History(3);
  for (let i = 0; i < 5; i++) h.push(entry(i));
  expect(h.undoDepth).toBe(3);
});

test('collapse is opt-in: a reversing change cancels the previous step only when asked', () => {
  const a = { elements: [], files: {} };
  const b = { elements: [{ id: 'x', version: 1 }], files: {} };
  const h = new History();
  h.push({ kind: 'scene', pageId: 'p', before: a, after: b });
  h.push({ kind: 'scene', pageId: 'p', before: b, after: a });
  expect(h.undoDepth).toBe(2); // draw then erase stays two steps
  h.push({ kind: 'scene', pageId: 'p', before: a, after: b });
  h.push({ kind: 'scene', pageId: 'p', before: b, after: a }, { collapse: true });
  expect(h.undoDepth).toBe(2);
});
