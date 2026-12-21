import { GestureRecognizer, type GestureAction, type PointerSample } from './GestureRecognizer';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

let t = 0;
const s = (
  id: number,
  kind: PointerSample['kind'],
  x: number,
  y: number,
  size = 10,
): PointerSample => ({
  id,
  kind,
  x,
  y,
  width: size,
  height: size,
  t: (t += 16),
});

function setup() {
  const actions: GestureAction[] = [];
  const r = new GestureRecognizer((a) => actions.push(a));
  const types = () => actions.map((a) => a.type);
  return { r, actions, types };
}

describe('pen: write', () => {
  test('pen events go to the canvas and announce the pen', () => {
    const { r, types } = setup();
    expect(r.down(s(1, 'pen', 0, 0)).block).toBe(false);
    expect(r.move(s(1, 'pen', 50, 50)).block).toBe(false);
    expect(r.up(s(1, 'pen', 50, 50)).block).toBe(false);
    expect(types()).toEqual(['penSeen', 'penDown']);
    r.down(s(2, 'pen', 0, 0));
    expect(types()).toEqual(['penSeen', 'penDown', 'penDown']);
  });
});

describe('one finger: select or move', () => {
  test('before any pen is seen, a finger draws (no hand-over)', () => {
    const { r, types } = setup();
    expect(r.down(s(1, 'touch', 0, 0)).block).toBe(false);
    expect(types()).toEqual([]);
  });

  test('after a pen is seen, a finger asks for select', () => {
    const { r, types } = setup();
    r.down(s(1, 'pen', 0, 0));
    r.up(s(1, 'pen', 0, 0));
    r.down(s(2, 'touch', 100, 100));
    expect(types()).toContain('fingerDown');
  });
});

describe('two fingers: pan or zoom', () => {
  test('two fingers pass through to the canvas engine', () => {
    const { r, types } = setup();
    expect(r.down(s(1, 'touch', 0, 0)).block).toBe(false);
    expect(r.down(s(2, 'touch', 100, 0)).block).toBe(false);
    expect(r.move(s(2, 'touch', 200, 0)).block).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(types()).toEqual([]); // and no long press
  });
});

describe('palm or fist: erase', () => {
  test('a large contact erases and is kept from the canvas', () => {
    const { r, actions } = setup();
    expect(r.down(s(1, 'touch', 100, 100, 60)).block).toBe(true);
    expect(r.move(s(1, 'touch', 150, 100, 60)).block).toBe(true);
    expect(r.up(s(1, 'touch', 150, 100, 60)).block).toBe(true);
    expect(actions.map((a) => a.type)).toEqual(['palmStart', 'palmMove', 'palmEnd']);
    expect(actions[0]).toMatchObject({ x: 100, y: 100 });
    expect((actions[0] as { radius: number }).radius).toBeGreaterThanOrEqual(30);
  });

  test('cancel ends the erase', () => {
    const { r, types } = setup();
    r.down(s(1, 'touch', 0, 0, 80));
    r.cancel(1);
    expect(types()).toEqual(['palmStart', 'palmEnd']);
  });
});

describe('long press: context menu', () => {
  test('holding still opens the menu', () => {
    const { r, actions } = setup();
    r.down(s(1, 'touch', 200, 300));
    r.move(s(1, 'touch', 203, 302));
    vi.advanceTimersByTime(600);
    expect(actions).toEqual([{ type: 'longPress', x: 203, y: 302, pointerId: 1 }]);
  });

  test('moving or lifting early cancels it', () => {
    const { r, types } = setup();
    r.down(s(1, 'touch', 0, 0));
    r.move(s(1, 'touch', 40, 0));
    vi.advanceTimersByTime(700);
    r.up(s(1, 'touch', 40, 0));
    r.down(s(2, 'touch', 0, 0));
    vi.advanceTimersByTime(300);
    r.up(s(2, 'touch', 0, 0));
    vi.advanceTimersByTime(700);
    expect(types()).toEqual([]);
  });

  test('works with a pen too', () => {
    const { r, types } = setup();
    r.down(s(1, 'pen', 0, 0));
    vi.advanceTimersByTime(600);
    expect(types()).toContain('longPress');
  });
});

describe('three-finger swipe: next or previous page', () => {
  function swipe(r: GestureRecognizer, dx: number, dy = 0) {
    r.down(s(1, 'touch', 300, 300));
    r.down(s(2, 'touch', 350, 300));
    const third = r.down(s(3, 'touch', 400, 300));
    for (const id of [1, 2, 3]) r.move(s(id, 'touch', 250 + id * 50 + dx, 300 + dy));
    r.up(s(1, 'touch', 300 + dx, 300 + dy));
    r.up(s(2, 'touch', 350 + dx, 300 + dy));
    r.up(s(3, 'touch', 400 + dx, 300 + dy));
    return third;
  }

  test('swipe left goes to the next page', () => {
    const { r, actions } = setup();
    expect(swipe(r, -200).block).toBe(true);
    expect(actions).toEqual([{ type: 'swipe', direction: 'next' }]);
  });

  test('swipe right goes to the previous page', () => {
    const { r, actions } = setup();
    swipe(r, 200);
    expect(actions).toEqual([{ type: 'swipe', direction: 'previous' }]);
  });

  test('short or vertical movement is ignored', () => {
    const { r, actions } = setup();
    swipe(r, 50);
    swipe(r, 120, 300);
    expect(actions).toEqual([]);
  });
});

describe('pen double-tap: toggle pen and highlighter', () => {
  test('two quick taps in the same place toggle', () => {
    const { r, types } = setup();
    r.down(s(1, 'pen', 100, 100));
    r.up(s(1, 'pen', 101, 100));
    r.down(s(2, 'pen', 104, 102));
    r.up(s(2, 'pen', 104, 102));
    expect(types().filter((x) => x === 'penDoubleTap')).toHaveLength(1);
  });

  test('taps too far apart in time or space, or strokes, do not toggle', () => {
    const { r, types } = setup();
    r.down(s(1, 'pen', 100, 100));
    r.up(s(1, 'pen', 100, 100));
    t += 1000;
    r.down(s(2, 'pen', 100, 100));
    r.up(s(2, 'pen', 100, 100));
    r.down(s(3, 'pen', 300, 300));
    r.up(s(3, 'pen', 300, 300));
    r.down(s(4, 'pen', 300, 300));
    r.move(s(4, 'pen', 360, 300));
    r.up(s(4, 'pen', 360, 300));
    expect(types()).not.toContain('penDoubleTap');
  });
});
