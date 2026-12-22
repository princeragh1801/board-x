import type { BoardScene, SceneElement } from '../canvas/types';
import { TimelinePlayer, TimelineRecorder } from './timeline';

/** Deterministic random numbers */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
}

interface Truth {
  t: number;
  page: string;
  ids: string;
}

const signature = (s: BoardScene) =>
  s.elements
    .map((e) => `${e.id}:${(e.points as unknown[] | undefined)?.length ?? e.version}`)
    .join(',');

/**
 * A simulated 10-minute lesson: strokes drawn point by point (captured every 100 ms while
 * drawing), erasing, page changes and going back to earlier pages. Returns the timeline and
 * what the board really looked like at many moments.
 */
function tenMinuteLesson() {
  const rand = rng(42);
  const rec = new TimelineRecorder();
  const pages = new Map<string, SceneElement[]>([['p1', []]]);
  let page = 'p1';
  let n = 0;
  const truth: Truth[] = [];
  const snap = (t: number) => {
    const scene = { elements: pages.get(page)!, files: {} };
    rec.capture(page, scene, t);
    truth.push({ t, page, ids: signature(scene) });
  };
  let t = 0;
  snap(t);
  while (t < 600_000) {
    const r = rand();
    if (r < 0.04) {
      // New page or back to an earlier one
      const ids = [...pages.keys()];
      page =
        rand() < 0.5 || ids.length === 1
          ? `p${ids.length + 1}`
          : ids[Math.floor(rand() * ids.length)];
      if (!pages.has(page)) pages.set(page, []);
      t += 500;
      snap(t);
    } else if (r < 0.1 && pages.get(page)!.length) {
      // Erase a stroke
      const els = pages.get(page)!;
      els.splice(Math.floor(rand() * els.length), 1);
      t += 300;
      snap(t);
    } else {
      // Draw a stroke over 0.5–3 s
      const id = `s${++n}`;
      const index = `a${String(n).padStart(6, '0')}`;
      const x = rand() * 1000;
      const y = rand() * 600;
      const pts: number[][] = [[0, 0]];
      const steps = 5 + Math.floor(rand() * 25);
      for (let i = 0; i <= steps; i++) {
        pts.push([i * 3, Math.sin(i) * 10]);
        const el: SceneElement = {
          id,
          index,
          type: 'freedraw',
          x,
          y,
          version: pts.length,
          points: [...pts],
        };
        const els = pages.get(page)!.filter((e) => e.id !== id);
        pages.set(page, [...els, el]);
        t += 100;
        snap(t);
      }
      t += Math.floor(rand() * 2000);
    }
  }
  return { timeline: rec.finish(t), truth };
}

describe('lesson timeline', () => {
  const { timeline, truth } = tenMinuteLesson();

  it('a 10-minute lesson replays exactly in step at every captured moment', () => {
    expect(timeline.duration).toBeGreaterThanOrEqual(600_000);
    const player = new TimelinePlayer(timeline);
    for (const s of truth) {
      const f = player.frameAt(s.t);
      expect(f.pageId).toBe(s.page);
      expect(signature(f.scene)).toBe(s.ids);
    }
  });

  it('seeks backwards and forwards to any moment', () => {
    const player = new TimelinePlayer(timeline);
    const rand = rng(7);
    for (let i = 0; i < 300; i++) {
      const s = truth[Math.floor(rand() * truth.length)];
      // Between two captures the board shows the earlier one
      const f = player.frameAt(s.t + 40);
      const expected = [...truth].reverse().find((x) => x.t <= s.t + 40)!;
      expect(f.pageId).toBe(expected.page);
      expect(signature(f.scene)).toBe(expected.ids);
    }
  });

  it('stores strokes being drawn as references to the finished stroke (small files)', () => {
    const refs = timeline.events.flatMap((e) => e.set ?? []).filter((e) => 'ref' in e);
    const full = timeline.events.flatMap((e) => e.set ?? []).filter((e) => !('ref' in e));
    expect(refs.length).toBeGreaterThan(full.length * 3);
    // JSON stays small: well under 2 MB for 10 minutes
    expect(JSON.stringify(timeline).length).toBeLessThan(2_000_000);
  });

  it('returns the same frame object while nothing changes', () => {
    const player = new TimelinePlayer(timeline);
    const a = player.frameAt(1000);
    expect(player.frameAt(1001)).toBe(a);
  });
});

test('a moved stroke keeps its own copy while being drawn', () => {
  const rec = new TimelineRecorder();
  const el = (n: number, x: number, v: number): SceneElement => ({
    id: 'a',
    type: 'freedraw',
    x,
    y: 0,
    version: v,
    points: Array.from({ length: n }, (_, i) => [i, 0]),
  });
  rec.capture('p', { elements: [], files: {} }, 0);
  rec.capture('p', { elements: [el(2, 0, 1)], files: {} }, 100);
  rec.capture('p', { elements: [el(5, 0, 2)], files: {} }, 200);
  rec.capture('p', { elements: [el(5, 50, 3)], files: {} }, 300); // dragged
  const tl = rec.finish(400);
  const player = new TimelinePlayer(tl);
  expect(player.frameAt(150).scene.elements[0].x).toBe(0);
  expect(player.frameAt(250).scene.elements[0].x).toBe(0);
  expect(player.frameAt(350).scene.elements[0].x).toBe(50);
  expect(rec.capture('p', { elements: [el(5, 50, 3)], files: {} }, 500)).toBe(false);
});

test('deleted elements and images', () => {
  const rec = new TimelineRecorder();
  const img = { id: 'i', type: 'image', version: 1, fileId: 'f1' };
  rec.capture('p', { elements: [img], files: { f1: { id: 'f1' } } }, 0);
  rec.capture('p', { elements: [{ ...img, isDeleted: true, version: 2 }], files: {} }, 10);
  const tl = rec.finish();
  expect(tl.files).toEqual({ f1: { id: 'f1' } });
  const player = new TimelinePlayer(tl);
  expect(player.frameAt(5).scene.elements).toHaveLength(1);
  expect(player.frameAt(10).scene.elements).toHaveLength(0);
  expect(player.frameAt(-1).pageId).toBeNull();
});
