import { clampPosition, EDGE_MARGIN, followPosition } from './followPosition';

const toolbar = { width: 60, height: 400 };
const viewport = { width: 1920, height: 1080 };

test('goes to the left edge when the hand is on the left, centred on the hand', () => {
  expect(followPosition({ x: 300, y: 700 }, toolbar, viewport)).toEqual({ x: EDGE_MARGIN, y: 500 });
});

test('goes to the right edge when the hand is on the right', () => {
  const p = followPosition({ x: 1500, y: 540 }, toolbar, viewport);
  expect(p.x).toBe(1920 - 60 - EDGE_MARGIN);
});

test('stays inside the viewport', () => {
  expect(followPosition({ x: 10, y: 5 }, toolbar, viewport).y).toBe(EDGE_MARGIN);
  expect(followPosition({ x: 10, y: 1079 }, toolbar, viewport).y).toBe(1080 - 400 - EDGE_MARGIN);
  expect(clampPosition({ x: -50, y: 99999 }, toolbar, viewport)).toEqual({
    x: EDGE_MARGIN,
    y: 1080 - 400 - EDGE_MARGIN,
  });
});

describe('a row toolbar (one row at the top)', () => {
  const row = { width: 700, height: 56 };

  test('goes to the bottom edge when the hand is low, centred on the hand', () => {
    expect(followPosition({ x: 1100, y: 900 }, row, viewport)).toEqual({
      x: 750,
      y: 1080 - 56 - EDGE_MARGIN,
    });
  });

  test('goes to the top edge when the hand is high, inside the screen', () => {
    expect(followPosition({ x: 1900, y: 100 }, row, viewport)).toEqual({
      x: 1920 - 700 - EDGE_MARGIN,
      y: EDGE_MARGIN,
    });
  });
});
