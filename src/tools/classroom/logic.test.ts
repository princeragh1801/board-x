import * as Y from 'yjs';
import {
  makeGroups,
  pickName,
  randomInt,
  rollDice,
  shuffle,
  sliceAt,
  spinRotation,
  type Rng,
} from './random';
import { elapsed, formatDuration, isRunning, pause, remaining, start, stoppedClock } from './clock';
import { ClassListStore, parseNames } from './ClassListStore';

/** Deterministic generator (mulberry32). */
function seeded(seed: number): Rng {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('random helpers', () => {
  it('randomInt stays in range, even when rng returns 1', () => {
    expect(randomInt(6, () => 0)).toBe(0);
    expect(randomInt(6, () => 0.9999)).toBe(5);
    expect(randomInt(6, () => 1)).toBe(5);
  });

  it('shuffle keeps every item', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    const out = shuffle(items, seeded(1));
    expect([...out].sort()).toEqual(items);
    expect(items).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('rolls dice between 1 and 6, and every face comes up', () => {
    const rng = seeded(7);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const roll = rollDice(3, rng);
      expect(roll).toHaveLength(3);
      roll.forEach((v) => {
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(6);
        seen.add(v);
      });
    }
    expect(seen.size).toBe(6);
  });

  it('makes a given number of balanced groups with everyone in one group', () => {
    const names = Array.from({ length: 23 }, (_, i) => `N${i}`);
    const groups = makeGroups(names, 'count', 4, seeded(3));
    expect(groups).toHaveLength(4);
    expect(groups.map((g) => g.length).sort()).toEqual([5, 6, 6, 6]);
    expect(groups.flat().sort()).toEqual([...names].sort());
  });

  it('makes groups of about a given size', () => {
    const names = Array.from({ length: 10 }, (_, i) => `N${i}`);
    expect(makeGroups(names, 'size', 3, seeded(2))).toHaveLength(3);
    expect(makeGroups(names, 'size', 2, seeded(2))).toHaveLength(5);
    expect(makeGroups(names, 'count', 50, seeded(2))).toHaveLength(10);
    expect(makeGroups([], 'count', 3)).toEqual([]);
  });

  it('picks every name once before repeating', () => {
    const rng = seeded(11);
    let picked: number[] = [];
    const firstRound = new Set<number>();
    for (let i = 0; i < 5; i++) {
      const r = pickName(5, picked, rng)!;
      firstRound.add(r.index);
      picked = r.picked;
    }
    expect(firstRound.size).toBe(5);
    const next = pickName(5, picked, rng)!;
    expect(next.picked).toEqual([next.index]);
    expect(pickName(0, [])).toBeNull();
  });

  it('spins forward and stops with the chosen slice under the pointer', () => {
    let rotation = 0;
    for (const [segments, index] of [
      [8, 3],
      [8, 0],
      [5, 4],
      [30, 17],
    ]) {
      const next = spinRotation(rotation, segments, index);
      expect(next - rotation).toBeGreaterThanOrEqual(5 * 360);
      expect(sliceAt(next, segments)).toBe(index);
      rotation = next;
    }
  });
});

describe('clock', () => {
  it('counts only while running', () => {
    let c = start(stoppedClock, 1000);
    expect(isRunning(c)).toBe(true);
    expect(elapsed(c, 4000)).toBe(3000);
    c = pause(c, 4000);
    expect(elapsed(c, 10_000)).toBe(3000);
    c = start(c, 10_000);
    expect(elapsed(c, 11_500)).toBe(4500);
    expect(start(c, 99_999)).toBe(c);
  });

  it('counts down to zero and no further', () => {
    const c = start(stoppedClock, 0);
    expect(remaining(60_000, c, 15_000)).toBe(45_000);
    expect(remaining(60_000, c, 90_000)).toBe(0);
  });

  it('formats durations', () => {
    expect(formatDuration(75_000)).toBe('1:15');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
    expect(formatDuration(1_250, { tenths: true })).toBe('0:01.2');
    expect(formatDuration(59_001, { roundUp: true })).toBe('1:00');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('class lists', () => {
  it('parses pasted names', () => {
    expect(parseNames(' Asha \n\nRavi,  Meera  Nair ;Kabir\t Zoya ')).toEqual([
      'Asha',
      'Ravi',
      'Meera Nair',
      'Kabir',
      'Zoya',
    ]);
  });

  it('saves, edits and removes lists, notifying listeners', () => {
    const store = new ClassListStore();
    const seen: number[] = [];
    store.subscribe(() => seen.push(store.lists().length));
    const a = store.save({ name: 'Class 5B', names: ['Asha', ' Ravi ', ''] });
    store.save({ name: 'Class 3A', names: ['Kabir'] });
    expect(store.lists().map((l) => l.name)).toEqual(['Class 3A', 'Class 5B']);
    expect(store.get(a.id)!.names).toEqual(['Asha', 'Ravi']);
    const snapshot = store.lists();
    expect(store.lists()).toBe(snapshot);
    store.save({ ...a, names: ['Asha', 'Ravi', 'Meera'] });
    expect(store.get(a.id)!.names).toHaveLength(3);
    store.remove(a.id);
    expect(store.lists()).toHaveLength(1);
    expect(seen).toEqual([1, 2, 2, 1]);
  });

  it('survives a reload of the document (offline storage round trip)', () => {
    const first = new ClassListStore();
    first.save({ name: 'Class 5B', names: ['Asha', 'Ravi'] });
    const saved = Y.encodeStateAsUpdate(first.doc);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, saved);
    const reloaded = new ClassListStore(doc);
    expect(reloaded.lists()[0]).toMatchObject({ name: 'Class 5B', names: ['Asha', 'Ravi'] });
  });
});
