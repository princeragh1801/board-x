import { WetInk, DEFAULT_WET_INK, type InkContext } from './wetInk';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';

function recorder() {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, prop: string) =>
      prop in target
        ? target[prop]
        : (...args: unknown[]) =>
            calls.push(
              `${prop}(${args.map((a) => (typeof a === 'number' ? Math.round(a) : a)).join(',')})`,
            ),
    set: (target, prop: string, value) => {
      target[prop] = value;
      return true;
    },
  }) as unknown as InkContext;
  return { ctx, calls };
}

function setup() {
  const input = document.createElement('div');
  const canvas = document.createElement('canvas');
  document.body.append(input, canvas);
  Object.defineProperty(input, 'clientWidth', { value: 1000 });
  const engine = new FakeCanvasEngine();
  let now = 0;
  const { ctx, calls } = recorder();
  const ink = new WetInk(input, canvas, engine, DEFAULT_WET_INK, () => now, ctx);
  const detach = ink.attach();
  const fire = (type: string, init: Partial<PointerEvent> & { t: number }) => {
    now = init.t;
    const e = new MouseEvent(type, { bubbles: true, clientX: init.clientX, clientY: init.clientY });
    Object.defineProperties(e, {
      pointerId: { value: init.pointerId ?? 1 },
      pointerType: { value: init.pointerType ?? 'pen' },
      width: { value: init.width ?? 1 },
      height: { value: init.height ?? 1 },
      timeStamp: { value: init.t },
    });
    input.dispatchEvent(e);
  };
  return { engine, ink, ctx, calls, fire, detach };
}

test('draws the pen stroke straight away, keeping only the newest part', () => {
  const { ink, calls, fire } = setup();
  fire('pointerdown', { clientX: 10, clientY: 10, t: 0 });
  expect(calls.some((c) => c.startsWith('arc('))).toBe(true); // the dot under the pen
  fire('pointermove', { clientX: 20, clientY: 10, t: 30 });
  fire('pointermove', { clientX: 30, clientY: 10, t: 60 });
  expect(calls.filter((c) => c.startsWith('lineTo(')).length).toBeGreaterThan(0);
  fire('pointermove', { clientX: 40, clientY: 10, t: 150 });
  // Points older than the 80 ms trail (except the one joining the tip) are gone.
  expect(ink.visiblePoints().map((p) => p.x)).toEqual([30, 40]);
});

test('uses the ink colour, at a width that stays inside the real stroke', () => {
  const { engine, ctx, fire } = setup();
  engine.setInkStyle({ color: '#e03131', width: 2 });
  fire('pointerdown', { clientX: 10, clientY: 10, t: 0 });
  fire('pointermove', { clientX: 20, clientY: 10, t: 10 });
  expect(ctx.strokeStyle).toBe('#e03131');
  expect(ctx.lineWidth).toBeCloseTo(2 * 4.25 * 0.4);
});

test('does nothing for other tools, palms and right-clicks', () => {
  const { engine, ink, fire } = setup();
  engine.setTool('highlighter');
  fire('pointerdown', { clientX: 10, clientY: 10, t: 0 });
  expect(ink.visiblePoints()).toEqual([]);
  engine.setTool('pen');
  fire('pointerdown', {
    clientX: 10,
    clientY: 10,
    t: 0,
    pointerType: 'touch',
    width: 60,
    height: 60,
  });
  expect(ink.visiblePoints()).toEqual([]);
});

test('a finger that gestures turn into "select" never shows ink', () => {
  const { engine, ink, calls, fire } = setup();
  fire('pointerdown', { clientX: 10, clientY: 10, t: 0, pointerType: 'touch' });
  expect(calls).toEqual([]); // touch waits for the first move
  engine.setTool('select'); // what the gesture layer does for a finger once a pen was seen
  fire('pointermove', { clientX: 20, clientY: 10, t: 10, pointerType: 'touch' });
  expect(ink.visiblePoints()).toEqual([]);
});

test('a second finger (pinch) cancels the ink', () => {
  const { ink, fire } = setup();
  fire('pointerdown', { clientX: 10, clientY: 10, t: 0, pointerType: 'touch' });
  fire('pointermove', { clientX: 20, clientY: 10, t: 10, pointerType: 'touch' });
  expect(ink.visiblePoints().length).toBeGreaterThan(0);
  fire('pointerdown', { clientX: 200, clientY: 10, t: 20, pointerType: 'touch', pointerId: 2 });
  expect(ink.visiblePoints()).toEqual([]);
});
