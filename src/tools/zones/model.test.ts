import {
  addStroke,
  clearZone,
  canUndo,
  EMPTY_ZONE,
  eraseAt,
  minZoneCount,
  pxPerUnit,
  simplify,
  strokeHit,
  undo,
  zoneRects,
  type Stroke,
} from './model';

const line = (id: string, y: number): Stroke => ({
  id,
  color: '#000',
  width: 2,
  points: [
    { x: 0, y },
    { x: 100, y },
  ],
});

describe('zone layout', () => {
  it('puts 2 or 3 zones side by side on a landscape board, stacked on a portrait one', () => {
    expect(zoneRects(2, 1200, 800)).toEqual([
      { x: 0, y: 0, width: 600, height: 800 },
      { x: 600, y: 0, width: 600, height: 800 },
    ]);
    expect(zoneRects(3, 900, 600).map((r) => r.x)).toEqual([0, 300, 600]);
    expect(zoneRects(2, 400, 800).map((r) => r.y)).toEqual([0, 400]);
  });

  it('makes a 2 × 2 grid for four zones', () => {
    expect(zoneRects(4, 1000, 600)).toEqual([
      { x: 0, y: 0, width: 500, height: 300 },
      { x: 500, y: 0, width: 500, height: 300 },
      { x: 0, y: 300, width: 500, height: 300 },
      { x: 500, y: 300, width: 500, height: 300 },
    ]);
  });

  it('never offers fewer zones than would hide a team’s ink', () => {
    const inked = addStroke(EMPTY_ZONE, line('a', 0));
    expect(minZoneCount([EMPTY_ZONE, EMPTY_ZONE, EMPTY_ZONE, EMPTY_ZONE])).toBe(2);
    expect(minZoneCount([inked, EMPTY_ZONE, inked, EMPTY_ZONE])).toBe(3);
    expect(minZoneCount([EMPTY_ZONE, EMPTY_ZONE, EMPTY_ZONE, inked])).toBe(4);
  });
});

describe('zone ink', () => {
  it('undoes strokes, erasing and clearing in order', () => {
    let z = addStroke(EMPTY_ZONE, line('a', 10));
    z = addStroke(z, line('b', 50));
    z = addStroke(z, line('c', 90));
    z = eraseAt(z, { x: 50, y: 52 }, 5, 'sweep1');
    expect(z.strokes.map((s) => s.id)).toEqual(['a', 'c']);
    z = clearZone(z);
    expect(z.strokes).toEqual([]);
    z = undo(z);
    expect(z.strokes.map((s) => s.id)).toEqual(['a', 'c']);
    z = undo(z);
    expect(z.strokes.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    z = undo(z);
    expect(z.strokes.map((s) => s.id)).toEqual(['a', 'b']);
    z = undo(undo(z));
    expect(z.strokes).toEqual([]);
    expect(canUndo(z)).toBe(false);
    expect(undo(z)).toBe(z);
  });

  it('treats one eraser sweep as one undo step and restores the original order', () => {
    let z = [line('a', 10), line('b', 50), line('c', 90)].reduce(addStroke, EMPTY_ZONE);
    z = eraseAt(z, { x: 20, y: 90 }, 4, 's');
    z = eraseAt(z, { x: 20, y: 10 }, 4, 's');
    expect(z.strokes.map((s) => s.id)).toEqual(['b']);
    expect(z.history.filter((h) => h.type === 'erase')).toHaveLength(1);
    expect(undo(z).strokes.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    // A new sweep is a separate step
    z = eraseAt(z, { x: 20, y: 50 }, 4, 't');
    expect(undo(z).strokes.map((s) => s.id)).toEqual(['b']);
  });

  it('hits strokes within the eraser radius plus half the line width', () => {
    const s = line('a', 0);
    expect(strokeHit(s, { x: 50, y: 10 }, 8)).toBe(true); // 8 + 2
    expect(strokeHit(s, { x: 50, y: 11 }, 8)).toBe(false);
    expect(strokeHit(s, { x: 111, y: 0 }, 8)).toBe(false);
    expect(strokeHit({ ...s, points: [{ x: 5, y: 5 }] }, { x: 5, y: 12 }, 6)).toBe(true);
  });

  it('ignores empty strokes and leaves an untouched zone unchanged', () => {
    expect(addStroke(EMPTY_ZONE, { ...line('a', 0), points: [] })).toBe(EMPTY_ZONE);
    expect(eraseAt(EMPTY_ZONE, { x: 0, y: 0 }, 10, 'x')).toBe(EMPTY_ZONE);
    expect(clearZone(EMPTY_ZONE)).toBe(EMPTY_ZONE);
  });

  it('thins out points that are too close but keeps the end point', () => {
    const pts = [0, 0.5, 1, 2, 2.2, 5].map((x) => ({ x, y: 0 }));
    expect(simplify(pts).map((p) => p.x)).toEqual([0, 2, 5]);
  });
});

test('zone units follow the zone’s shorter side', () => {
  expect(pxPerUnit(600, 400)).toBe(0.4);
  expect(pxPerUnit(300, 900)).toBe(0.3);
  expect(pxPerUnit(0, 0)).toBe(1);
});
