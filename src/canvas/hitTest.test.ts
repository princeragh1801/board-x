import { distanceToSegment, hitsElement } from './hitTest';

test('distance to a segment', () => {
  expect(distanceToSegment(5, 5, 0, 0, 10, 0)).toBe(5);
  expect(distanceToSegment(-3, 4, 0, 0, 10, 0)).toBe(5);
});

test('box elements are hit inside or within the radius', () => {
  const box = { x: 0, y: 0, width: 100, height: 50 };
  expect(hitsElement(box, 50, 25, 1)).toBe(true);
  expect(hitsElement(box, 110, 25, 15)).toBe(true);
  expect(hitsElement(box, 130, 25, 15)).toBe(false);
});

test('strokes are hit only near their path, not their whole box', () => {
  const stroke = {
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    strokeWidth: 2,
    points: [
      [0, 0],
      [100, 100],
    ] as const,
  };
  expect(hitsElement(stroke, 50, 52, 5)).toBe(true);
  expect(hitsElement(stroke, 90, 10, 5)).toBe(false);
});

test('rotation is taken into account', () => {
  const box = { x: 0, y: 40, width: 100, height: 20, angle: Math.PI / 2 };
  expect(hitsElement(box, 50, 5, 1)).toBe(true); // rotated to stand upright around (50, 50)
  expect(hitsElement(box, 5, 50, 1)).toBe(false);
});

test('locked elements (imported pages) are never erased', () => {
  expect(hitsElement({ x: 0, y: 0, width: 10, height: 10, locked: true }, 5, 5, 50)).toBe(false);
});
