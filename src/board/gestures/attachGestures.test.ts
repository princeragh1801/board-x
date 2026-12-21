import { attachGestures } from './attachGestures';
import { BoardSession } from '../BoardSession';
import { BoardStore } from '../../storage/BoardStore';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';

let el: HTMLDivElement;
let child: HTMLDivElement;
beforeEach(() => {
  el = document.createElement('div');
  child = document.createElement('div');
  el.appendChild(child);
  document.body.appendChild(el);
});
afterEach(() => el.remove());

function ptr(type: string, id: number, kind: string, x: number, y: number, size = 10) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.assign(e, { pointerId: id, pointerType: kind, width: size, height: size });
  child.dispatchEvent(e);
  return e;
}

function setup() {
  const store = new BoardStore();
  store.ensureFirstPage();
  store.addPage();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  const cb = { onLongPress: vi.fn(), onPalm: vi.fn(), onRecognised: vi.fn() };
  const reachedCanvas = vi.fn();
  child.addEventListener('pointerdown', reachedCanvas);
  const detach = attachGestures(el, engine, session, cb);
  return { store, engine, session, cb, reachedCanvas, detach };
}

test('palm erases in one batch and never reaches the canvas', () => {
  const { engine, cb, reachedCanvas } = setup();
  ptr('pointerdown', 1, 'touch', 100, 100, 70);
  ptr('pointermove', 1, 'touch', 140, 100, 70);
  expect(engine.batch).toBe(1);
  ptr('pointerup', 1, 'touch', 140, 100, 70);
  expect(engine.batch).toBe(0);
  expect(engine.erased.map((e) => e.x)).toEqual([100, 140]);
  expect(reachedCanvas).not.toHaveBeenCalled();
  expect(cb.onPalm).toHaveBeenLastCalledWith(null);
});

test('after the pen is used, a finger selects and the pen gets its tool back', () => {
  const { engine } = setup();
  engine.setTool('highlighter');
  ptr('pointerdown', 1, 'pen', 10, 10);
  ptr('pointerup', 1, 'pen', 60, 60);
  ptr('pointerdown', 2, 'touch', 100, 100);
  expect(engine.tool).toBe('select');
  ptr('pointerup', 2, 'touch', 100, 100);
  ptr('pointerdown', 3, 'pen', 10, 10);
  expect(engine.tool).toBe('highlighter');
});

test('three-finger swipe changes page', () => {
  const { session, cb } = setup();
  ptr('pointerdown', 1, 'touch', 300, 300);
  ptr('pointerdown', 2, 'touch', 350, 300);
  ptr('pointerdown', 3, 'touch', 400, 300);
  for (const id of [1, 2, 3]) ptr('pointermove', id, 'touch', 100 + id * 50, 300);
  for (const id of [1, 2, 3]) ptr('pointerup', id, 'touch', 100 + id * 50, 300);
  expect(session.getState().currentIndex).toBe(1);
  expect(cb.onRecognised).toHaveBeenCalledWith('swipe-next');
});

test('long press opens the menu and removes the dot it drew, leaving no undo step', async () => {
  vi.useFakeTimers();
  const { engine, session, cb } = setup();
  engine.userDraws(); // an earlier, real stroke
  const depth = session.history.undoDepth;
  ptr('pointerdown', 1, 'touch', 200, 200);
  engine.userDraws(); // the canvas started a dot under the finger
  vi.advanceTimersByTime(600);
  expect(cb.onLongPress).toHaveBeenCalledWith(200, 200);
  ptr('pointerup', 1, 'touch', 200, 200);
  vi.advanceTimersByTime(1);
  expect(engine.scene.elements).toHaveLength(1);
  expect(session.history.undoDepth).toBe(depth);
  vi.useRealTimers();
});

test('right-click opens the menu', () => {
  const { cb } = setup();
  const e = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 5,
    clientY: 6,
  });
  child.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(true);
  expect(cb.onLongPress).toHaveBeenCalledWith(5, 6);
});

test('pen double-tap toggles pen and highlighter and removes the tap dots', async () => {
  vi.useFakeTimers();
  const { engine, cb } = setup();
  for (const id of [1, 2]) {
    ptr('pointerdown', id, 'pen', 100, 100);
    engine.userDraws(); // dot
    ptr('pointerup', id, 'pen', 100, 100);
  }
  expect(engine.tool).toBe('highlighter');
  expect(cb.onRecognised).toHaveBeenCalledWith('highlighter');
  vi.advanceTimersByTime(1);
  expect(engine.scene.elements).toHaveLength(0);
  vi.useRealTimers();
});

test('detach removes listeners', () => {
  const { engine, detach } = setup();
  detach();
  ptr('pointerdown', 1, 'touch', 0, 0, 80);
  expect(engine.batch).toBe(0);
});
