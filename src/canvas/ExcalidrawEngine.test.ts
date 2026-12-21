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
