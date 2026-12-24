import { ExcalidrawEngine, fitRect, isSettled } from './ExcalidrawEngine';
import { createFakeApi } from '../test/fakeExcalidrawApi';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

// Excalidraw cannot load in jsdom (no canvas). Stub the helpers the engine uses; the real library
// is exercised by the Playwright tests.
vi.mock('@excalidraw/excalidraw', () => ({
  CaptureUpdateAction: { IMMEDIATELY: 'IMMEDIATELY', NEVER: 'NEVER', EVENTUALLY: 'EVENTUALLY' },
  getSceneVersion: (els: { version: number }[]) => els.reduce((n, e) => n + e.version, 0),
  restoreElements: (els: unknown[]) => els,
  convertToExcalidrawElements: (els: object[]) =>
    els.map((e, i) => ({ id: `new${i}`, version: 1, ...e })),
  newElementWith: (el: { version: number }, patch: object) => ({
    ...el,
    ...patch,
    version: el.version + 1,
  }),
  viewportCoordsToSceneCoords: (
    { clientX, clientY }: { clientX: number; clientY: number },
    s: { scrollX: number; scrollY: number; zoom: { value: number } },
  ) => ({ x: clientX / s.zoom.value - s.scrollX, y: clientY / s.zoom.value - s.scrollY }),
  exportToBlob: vi.fn(),
  exportToSvg: vi.fn(),
}));

function setup() {
  const api = createFakeApi();
  const engine = new ExcalidrawEngine(api as unknown as ExcalidrawImperativeAPI);
  return { api, engine };
}

test('opens with the pen ready', () => {
  const { api, engine } = setup();
  expect(engine.getTool()).toBe('pen');
  expect(api.appState.activeTool.type).toBe('freedraw');
});

test('setTool switches the excalidraw tool and notifies listeners', () => {
  const { api, engine } = setup();
  const seen: string[] = [];
  engine.onToolChange((t) => seen.push(t));
  engine.setTool('highlighter');
  expect(api.appState.activeTool.type).toBe('freedraw');
  expect(api.appState.currentItemOpacity).toBe(40);
  engine.setTool('eraser');
  expect(api.appState.activeTool.type).toBe('eraser');
  expect(seen).toEqual(['highlighter', 'eraser']);
});

test('tool changes made inside the canvas are reported', () => {
  const { api, engine } = setup();
  const seen: string[] = [];
  engine.onToolChange((t) => seen.push(t));
  api.userPicksTool('rectangle');
  expect(engine.getTool()).toBe('rectangle');
  expect(seen).toEqual(['rectangle']);
});

test('drawing fires onSceneChange; loadScene does not', () => {
  const { api, engine } = setup();
  const scenes: number[] = [];
  engine.onSceneChange((s) => scenes.push(s.elements.length));
  api.userDraws();
  expect(scenes).toEqual([1]);
  engine.loadScene({ elements: [], files: {} });
  expect(scenes).toEqual([1]);
  expect(api.historyCleared).toBe(1);
  api.userDraws();
  expect(scenes).toEqual([1, 1]);
});

test('getScene excludes deleted elements and unused files', () => {
  const { api, engine } = setup();
  api.addFiles([{ id: 'used' }, { id: 'unused' }]);
  api.userDraws({ type: 'image', fileId: 'used' });
  api.userDraws({ isDeleted: true });
  const scene = engine.getScene();
  expect(scene.elements).toHaveLength(1);
  expect(Object.keys(scene.files)).toEqual(['used']);
});

test('ink style applies to the pen', () => {
  const { api, engine } = setup();
  engine.setInkStyle({ color: '#e03131', width: 4 });
  expect(api.appState.currentItemStrokeColor).toBe('#e03131');
  expect(api.appState.currentItemStrokeWidth).toBe(4);
  expect(engine.getInkStyle()).toEqual({ color: '#e03131', width: 4 });
});

test('getSelectedText returns selected text elements', () => {
  const { api, engine } = setup();
  api.userDraws({ id: 't1', type: 'text', text: 'Hello' });
  api.userDraws({ id: 't2', type: 'text', text: 'World' });
  api.userDraws({ id: 'p1' });
  api.appState.selectedElementIds = { t2: true, p1: true };
  expect(engine.getSelectedText()).toBe('World');
});

test('viewport rect accounts for scroll and zoom', () => {
  const { api, engine } = setup();
  Object.assign(api.appState, { scrollX: -100, scrollY: 50, zoom: { value: 2 } });
  expect(engine.getViewportRect()).toEqual({ x: 100, y: -50, width: 500, height: 400 });
});

test('fitRect keeps aspect ratio and centres', () => {
  const r = fitRect({ width: 2000, height: 1000 }, { x: 0, y: 0, width: 1000, height: 1000 }, 1);
  expect(r).toEqual({ x: 0, y: 250, width: 1000, height: 500 });
  const small = fitRect({ width: 100, height: 50 }, { x: 0, y: 0, width: 1000, height: 1000 });
  expect(small.width).toBe(100);
});

test('addText appends a text element', () => {
  const { api, engine } = setup();
  const scenes: number[] = [];
  engine.onSceneChange((s) => scenes.push(s.elements.length));
  engine.addText({ text: 'Hi', x: 10, y: 20 });
  const [el] = api.getSceneElements();
  expect(el).toMatchObject({ type: 'text', text: 'Hi', x: 10, y: 20 });
  expect(scenes).toEqual([1]);
});

test('addImage registers the file and fits the image in the viewport', async () => {
  const { engine } = setup();
  await engine.addImage({
    dataUrl: 'data:image/png;base64,AAAA',
    mimeType: 'image/png',
    rect: { x: 0, y: 0, width: 100, height: 50 },
    locked: true,
  });
  const scene = engine.getScene();
  expect(scene.elements).toHaveLength(1);
  expect(scene.elements[0]).toMatchObject({ type: 'image', locked: true, width: 100 });
  expect(Object.keys(scene.files)).toHaveLength(1);
});

test('isSettled is false while drawing, dragging or editing text', () => {
  expect(isSettled({})).toBe(true);
  expect(isSettled({ newElement: {} })).toBe(false);
  expect(isSettled({ editingTextElement: {} })).toBe(false);
  expect(isSettled({ selectedElementsAreBeingDragged: true })).toBe(false);
  expect(isSettled({ isResizing: true })).toBe(false);
});

test('reports settled only when the stroke is finished, even if the version did not change', () => {
  const { api, engine } = setup();
  const seen: boolean[] = [];
  engine.onSceneChange((_s, info) => seen.push(info.settled));
  api.appState.newElement = { id: 'e1' };
  api.userDraws(); // stroke in progress
  api.appState.newElement = null;
  api.updateScene({}); // pointer up: same elements, now settled
  expect(seen).toEqual([false, true]);
});

describe('erase, delete and batches', () => {
  const box = (id: string, x: number, extra = {}) => ({
    id,
    type: 'rectangle',
    version: 1,
    x,
    y: 0,
    width: 50,
    height: 50,
    ...extra,
  });

  test('eraseAt deletes unlocked elements under the circle', () => {
    const { api, engine } = setup();
    api.userDraws(box('a', 0));
    api.userDraws(box('b', 200));
    api.userDraws(box('locked', 0, { locked: true }));
    expect(engine.eraseAt(25, 25, 10)).toBe(1);
    expect(engine.elementIds()).toEqual(['b', 'locked']);
  });

  test('eraseAt converts screen radius by zoom', () => {
    const { api, engine } = setup();
    api.userDraws(box('a', 0));
    Object.assign(api.appState, { zoom: { value: 2 } });
    // screen (140, 50) -> scene (70, 25): 20 px outside the box; 30 screen px = 15 scene px
    expect(engine.eraseAt(140, 50, 30)).toBe(0);
    expect(engine.eraseAt(140, 50, 50)).toBe(1);
  });

  test('deleteElements and selection ids', () => {
    const { api, engine } = setup();
    api.userDraws(box('a', 0));
    api.userDraws(box('b', 100));
    api.appState.selectedElementIds = { b: true };
    expect(engine.getSelectedIds()).toEqual(['b']);
    engine.deleteElements(['b']);
    expect(engine.elementIds()).toEqual(['a']);
  });

  test('changes inside a batch are unsettled; endBatch reports one settled change', () => {
    const { api, engine } = setup();
    api.userDraws(box('a', 0));
    api.userDraws(box('b', 100));
    const seen: boolean[] = [];
    engine.onSceneChange((_s, i) => seen.push(i.settled));
    engine.beginBatch();
    engine.eraseAt(25, 25, 5);
    engine.eraseAt(125, 25, 5);
    // In-progress changes are coalesced (see the 250 ms test below): nothing settled yet.
    expect(seen).toEqual([false]);
    engine.endBatch();
    expect(seen).toEqual([false, true]);
    engine.beginBatch();
    engine.endBatch(); // nothing changed: no event
    expect(seen).toHaveLength(2);
  });
});

test('in-progress changes are reported at most every 250 ms; the finished stroke at once', () => {
  vi.useFakeTimers();
  try {
    const { api, engine } = setup();
    const seen: [number, boolean][] = [];
    engine.onSceneChange((s, info) => seen.push([s.elements.length, info.settled]));
    api.appState.newElement = { id: 'e1' };
    api.userDraws(); // first move: reported straight away
    api.userDraws();
    api.userDraws();
    expect(seen).toEqual([[1, false]]);
    vi.advanceTimersByTime(250); // one trailing report with the latest state
    expect(seen).toEqual([
      [1, false],
      [3, false],
    ]);
    api.userDraws();
    api.appState.newElement = null;
    api.updateScene({}); // pen up: reported now, and the pending in-progress report is dropped
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([
      [1, false],
      [3, false],
      [4, true],
    ]);
  } finally {
    vi.useRealTimers();
  }
});

describe('options bar support', () => {
  test('the options follow the tool, and the selection when there is one', () => {
    const { api, engine } = setup();
    expect(engine.getStyleTarget()).toMatchObject({
      source: 'tool',
      props: ['strokeColor', 'strokeWidth', 'opacity'],
    });
    engine.setTool('eraser');
    expect(engine.getStyleTarget()).toBeNull();
    api.userDraws({
      id: 'r1',
      type: 'rectangle',
      strokeColor: '#1971c2',
      boundElements: [{ type: 'text', id: 't1' }],
    });
    api.userDraws({ id: 't1', type: 'text', containerId: 'r1', fontFamily: 7, fontSize: 36 });
    api.appState.selectedElementIds = { r1: true };
    api.userPicksTool('selection');
    const target = engine.getStyleTarget()!;
    expect(target.source).toBe('selection');
    // The shape and its label count as one object
    expect(target.count).toBe(1);
    expect(target.props).toContain('backgroundColor');
    expect(target.props).toContain('fontSize');
    expect(target.style).toMatchObject({
      strokeColor: '#1971c2',
      fontFamily: 'heading',
      fontSize: 36,
    });
  });

  test('a change applies to the selection and its label in one step, and to the next objects', () => {
    const { api, engine } = setup();
    api.userDraws({ id: 'r1', type: 'rectangle', boundElements: [{ type: 'text', id: 't1' }] });
    api.userDraws({ id: 't1', type: 'text', containerId: 'r1', text: 'Hi', fontSize: 20 });
    api.userDraws({ id: 'p1', type: 'freedraw' });
    api.appState.selectedElementIds = { r1: true };
    const updates = vi.spyOn(api, 'updateScene');
    engine.setStyle({ strokeColor: '#e03131', backgroundColor: '#ffec99', fontFamily: 'code' });
    const byId = Object.fromEntries(api.getSceneElements().map((e) => [e.id, e]));
    expect(byId.r1).toMatchObject({
      strokeColor: '#e03131',
      backgroundColor: '#ffec99',
      fillStyle: 'solid',
    });
    expect(byId.t1).toMatchObject({ strokeColor: '#e03131', fontFamily: 8 });
    expect(byId.p1.strokeColor).toBeUndefined(); // not selected
    const undoable = updates.mock.calls.filter(
      ([s]) => (s as { captureUpdate?: string }).captureUpdate === 'IMMEDIATELY',
    );
    expect(undoable).toHaveLength(1);
    // Remembered: the pen colour, and the code font for the next text
    expect(engine.getInkStyle().color).toBe('#e03131');
    expect(api.appState.currentItemFontFamily).toBe(8);
  });

  test('pen strokes are never drawn filled or dashed', () => {
    const { api, engine } = setup();
    engine.setTool('rectangle');
    engine.setStyle({ backgroundColor: '#ffec99', strokeStyle: 'dashed' });
    expect(api.appState.currentItemBackgroundColor).toBe('#ffec99');
    expect(api.appState.currentItemStrokeStyle).toBe('dashed');
    engine.setTool('pen');
    expect(api.appState.currentItemBackgroundColor).toBe('transparent');
    expect(api.appState.currentItemStrokeStyle).toBe('solid');
  });

  test('opacity and arrowheads carry to the next objects; the highlighter stays see-through', () => {
    const { api, engine } = setup();
    engine.setTool('arrow');
    expect(engine.getStyleTarget()!.props).toContain('arrowheads');
    expect(api.appState.currentItemEndArrowhead).toBe('arrow');
    expect(api.appState.currentItemStartArrowhead).toBeNull();
    engine.setStyle({ arrowheads: 'both', opacity: 50 });
    expect(api.appState.currentItemStartArrowhead).toBe('arrow');
    expect(api.appState.currentItemEndArrowhead).toBe('arrow');
    expect(api.appState.currentItemOpacity).toBe(50);
    engine.setTool('highlighter');
    expect(api.appState.currentItemOpacity).toBeLessThan(50);
    engine.setTool('pen');
    expect(api.appState.currentItemOpacity).toBe(50);
  });

  test('sharp corners for the next rectangles; lines and arrows keep their curve', () => {
    const { api, engine } = setup();
    engine.setTool('rectangle');
    expect(api.appState.currentItemRoundness).toBe('round');
    engine.setStyle({ corners: 'sharp' });
    expect(api.appState.currentItemRoundness).toBe('sharp');
    engine.setTool('line');
    expect(api.appState.currentItemRoundness).toBe('round');
    engine.setTool('diamond');
    expect(api.appState.currentItemRoundness).toBe('sharp');
    expect(engine.getStyleTarget()!.style.corners).toBe('sharp');
  });

  test('bold text keeps its other custom data and is measured again', () => {
    const { api, engine } = setup();
    api.userDraws({
      id: 't1',
      type: 'text',
      text: 'Hello',
      fontSize: 20,
      fontFamily: 5,
      width: 10,
      customData: { role: 'title' },
    });
    api.appState.selectedElementIds = { t1: true };
    api.userPicksTool('selection');
    expect(engine.getStyleTarget()!.props).toEqual(expect.arrayContaining(['bold', 'italic']));
    engine.setStyle({ bold: true });
    const t = api.getSceneElements()[0];
    expect(t.customData).toEqual({ role: 'title', bold: true });
    expect(t.width).not.toBe(10); // measured again
    expect(engine.getStyleTarget()!.style).toMatchObject({ bold: true, italic: false });
  });

  test('a new text box gets the remembered bold, italic and lines when typing starts', async () => {
    const { api, engine } = setup();
    engine.setTool('text');
    engine.setStyle({ bold: true, italic: true, strike: true });
    api.userDraws({ id: 'n1', type: 'text', text: '' });
    api.appState.editingTextElement = api.getSceneElements().at(-1);
    api.userPicksTool('text');
    await Promise.resolve();
    expect(api.getSceneElements().at(-1)!.customData).toEqual({
      bold: true,
      italic: true,
      underline: false,
      strike: true,
      highlight: null,
    });
    // Text that already has words is left alone
    api.appState.editingTextElement = null;
    api.userPicksTool('selection');
    api.userDraws({ id: 'old', type: 'text', text: 'Hi' });
    api.appState.editingTextElement = api.getSceneElements().at(-1);
    api.userPicksTool('text');
    await Promise.resolve();
    expect(api.getSceneElements().at(-1)!.customData).toBeUndefined();
  });

  test('a selected arrow gets both heads; a picture fades', () => {
    const { api, engine } = setup();
    api.userDraws({ id: 'a1', type: 'arrow', startArrowhead: null, endArrowhead: 'arrow' });
    api.userDraws({ id: 'i1', type: 'image' });
    api.appState.selectedElementIds = { a1: true, i1: true };
    api.userPicksTool('selection');
    expect(engine.getStyleTarget()!.props).toEqual(
      expect.arrayContaining(['arrowheads', 'opacity']),
    );
    engine.setStyle({ arrowheads: 'both', opacity: 25 });
    const byId = Object.fromEntries(api.getSceneElements().map((e) => [e.id, e]));
    expect(byId.a1).toMatchObject({ startArrowhead: 'arrow', endArrowhead: 'arrow', opacity: 25 });
    expect(byId.i1.opacity).toBe(25);
    expect(byId.i1.startArrowhead).toBeUndefined();
  });

  test('listeners hear about selection and tool changes, once per change', () => {
    const { api, engine } = setup();
    const heard = vi.fn();
    engine.onStyleTargetChange(heard);
    api.userDraws({ id: 'a' });
    heard.mockClear();
    api.appState.selectedElementIds = { a: true };
    api.userPicksTool('selection');
    expect(heard).toHaveBeenCalledTimes(1);
    api.userPicksTool('selection'); // nothing new
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test('duplicate copies the selection with its label, offset, and selects the copy', () => {
    const { api, engine } = setup();
    api.userDraws({
      id: 'r1',
      type: 'rectangle',
      x: 10,
      y: 10,
      index: 'a0',
      groupIds: [],
      boundElements: [{ type: 'text', id: 't1' }],
    });
    api.userDraws({
      id: 't1',
      type: 'text',
      x: 12,
      y: 12,
      index: 'a1',
      groupIds: [],
      containerId: 'r1',
    });
    api.userDraws({
      id: 'arrow',
      type: 'arrow',
      index: 'a2',
      groupIds: [],
      startBinding: { elementId: 'r1' },
    });
    api.appState.selectedElementIds = { r1: true };
    engine.duplicateSelection();
    const els = api.getSceneElements();
    expect(els).toHaveLength(5);
    const [rect, text] = els.slice(3) as Record<string, unknown>[];
    expect(rect).toMatchObject({ type: 'rectangle', x: 34, y: 34 });
    expect(rect.id).not.toBe('r1');
    expect(text).toMatchObject({ type: 'text', containerId: rect.id });
    expect(rect.boundElements).toEqual([{ type: 'text', id: text.id }]);
    expect(String(rect.index) > 'a2').toBe(true);
    expect(api.appState.selectedElementIds).toEqual({ [rect.id as string]: true });
  });

  test('bring to front and send to back move the selection with its label', () => {
    const { api, engine } = setup();
    for (const [id, index] of [
      ['a', 'a0'],
      ['b', 'a1'],
      ['c', 'a2'],
    ])
      api.userDraws({ id, index });
    api.appState.selectedElementIds = { a: true };
    engine.arrangeSelection('front');
    let order = api.getSceneElements();
    expect(order.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    expect(String(order[2].index) > 'a2').toBe(true);
    api.appState.selectedElementIds = { c: true };
    engine.arrangeSelection('back');
    order = api.getSceneElements();
    expect(order.map((e) => e.id)).toEqual(['c', 'b', 'a']);
    expect(String(order[0].index) < 'a1').toBe(true);
  });
});
