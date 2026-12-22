import type { BoardScene, SceneElement } from '../canvas/types';

/**
 * A lesson as a timeline of board changes: which page was shown, and which elements appeared,
 * changed or went away, at what time. Replaying it rebuilds the board at any moment, stroke by
 * stroke, in step with the recorded voice.
 */

/** A pen stroke while it was being drawn: the first `n` points of the stroke's next full copy. */
export interface ElementRef {
  ref: string;
  n: number;
}

export interface TimelineEvent {
  /** ms from the start of the recording */
  t: number;
  /** The page shown from now on; comes with `key`, all of that page's elements */
  page?: string;
  key?: SceneElement[];
  /** Elements added or changed */
  set?: (SceneElement | ElementRef)[];
  /** Ids of elements removed */
  del?: string[];
}

export interface Timeline {
  version: 1;
  /** ms */
  duration: number;
  events: TimelineEvent[];
  /** Images used by the elements (engine file data) */
  files: Record<string, unknown>;
}

export const TIMELINE_VERSION = 1;

function isRef(e: SceneElement | ElementRef): e is ElementRef {
  return 'ref' in e && !('id' in e);
}

function points(e: SceneElement): unknown[] | null {
  return e.type === 'freedraw' && Array.isArray(e.points) ? (e.points as unknown[]) : null;
}

/** Collects board changes into a timeline. The caller decides how often to capture. */
export class TimelineRecorder {
  private events: TimelineEvent[] = [];
  private files: Record<string, unknown> = {};
  private page: string | null = null;
  /** What the timeline says each page looks like so far */
  private known = new Map<string, Map<string, SceneElement>>();
  private last = 0;

  /** Record how the board looks at time t (ms). Returns true if anything changed. */
  capture(pageId: string, scene: BoardScene, t: number): boolean {
    this.last = Math.max(this.last, t);
    for (const [id, f] of Object.entries(scene.files ?? {}))
      if (!(id in this.files)) this.files[id] = f;
    const live = scene.elements.filter((e) => !e.isDeleted);
    if (pageId !== this.page) {
      this.page = pageId;
      this.known.set(pageId, new Map(live.map((e) => [e.id, e])));
      this.events.push({ t, page: pageId, key: live });
      return true;
    }
    const prev = this.known.get(pageId)!;
    const set: SceneElement[] = [];
    const seen = new Set<string>();
    for (const e of live) {
      seen.add(e.id);
      const old = prev.get(e.id);
      if (!old || old.version !== e.version || (old.version === undefined && old !== e)) {
        set.push(e);
        prev.set(e.id, e);
      }
    }
    const del = [...prev.keys()].filter((id) => !seen.has(id));
    del.forEach((id) => prev.delete(id));
    if (!set.length && !del.length) return false;
    const ev: TimelineEvent = { t };
    if (set.length) ev.set = set;
    if (del.length) ev.del = del;
    this.events.push(ev);
    return true;
  }

  get eventCount(): number {
    return this.events.length;
  }

  /**
   * End the recording at time t. Copies of a stroke made while it was being drawn are replaced
   * by references to its finished copy (the points so far), which keeps long lessons small.
   */
  finish(t: number = this.last): Timeline {
    const events = this.events.map((e) => ({ ...e }));
    const later = new Map<string, SceneElement>();
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      if (ev.key) ev.key.forEach((e) => later.delete(e.id));
      if (!ev.set) continue;
      ev.set = ev.set.map((e) => {
        if (isRef(e)) return e;
        const pts = points(e);
        const next = later.get(e.id);
        const nextPts = next && points(next);
        if (
          pts &&
          next &&
          nextPts &&
          next.x === e.x &&
          next.y === e.y &&
          nextPts.length >= pts.length
        ) {
          return { ref: e.id, n: pts.length };
        }
        later.set(e.id, e);
        return e;
      });
    }
    return {
      version: TIMELINE_VERSION,
      duration: Math.max(t, this.last),
      events,
      files: { ...this.files },
    };
  }
}

export interface ReplayFrame {
  pageId: string | null;
  scene: BoardScene;
  /** Pages seen so far, in order of first appearance */
  pageIndex: number;
}

function byIndex(a: SceneElement, b: SceneElement): number {
  const x = a.index ?? '';
  const y = b.index ?? '';
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Rebuilds the board at any time of a timeline. Moving forward is incremental. */
export class TimelinePlayer {
  readonly duration: number;
  private readonly events: {
    t: number;
    page?: string;
    key?: SceneElement[];
    set?: SceneElement[];
    del?: string[];
  }[];
  private readonly files: Record<string, unknown>;
  private pages = new Map<string, Map<string, SceneElement>>();
  private order: string[] = [];
  private page: string | null = null;
  private next = 0;
  private at = -1;
  private frame: ReplayFrame | null = null;

  constructor(timeline: Timeline) {
    this.duration = timeline.duration;
    this.files = timeline.files;
    // Resolve stroke references into partial copies of the finished stroke
    const later = new Map<string, SceneElement>();
    const resolved = timeline.events.map((e) => ({ ...e })) as TimelinePlayer['events'];
    for (let i = timeline.events.length - 1; i >= 0; i--) {
      const ev = timeline.events[i];
      ev.key?.forEach((e) => later.set(e.id, e));
      if (!ev.set) continue;
      resolved[i].set = ev.set.flatMap((e) => {
        if (!isRef(e)) {
          later.set(e.id, e);
          return [e];
        }
        const full = later.get(e.ref);
        const pts = full && points(full);
        if (!full || !pts) return [];
        return [
          {
            ...full,
            points: pts.slice(0, e.n),
            pressures: Array.isArray(full.pressures)
              ? full.pressures.slice(0, e.n)
              : full.pressures,
            version: e.n,
            versionNonce: e.n,
          },
        ];
      });
    }
    this.events = resolved;
  }

  private reset(): void {
    this.pages.clear();
    this.order = [];
    this.page = null;
    this.next = 0;
    this.at = -1;
    this.frame = null;
  }

  /** The board at time t (ms). The same object is returned while nothing changes. */
  frameAt(t: number): ReplayFrame {
    if (t < this.at) this.reset();
    this.at = t;
    let changed = this.frame === null;
    while (this.next < this.events.length && this.events[this.next].t <= t) {
      const ev = this.events[this.next++];
      changed = true;
      if (ev.page !== undefined) {
        this.page = ev.page;
        if (!this.order.includes(ev.page)) this.order.push(ev.page);
        this.pages.set(ev.page, new Map((ev.key ?? []).map((e) => [e.id, e])));
      }
      const els = this.page !== null ? this.pages.get(this.page) : undefined;
      if (!els) continue;
      ev.set?.forEach((e) => els.set(e.id, e));
      ev.del?.forEach((id) => els.delete(id));
    }
    if (changed || !this.frame) {
      const els = this.page !== null ? [...(this.pages.get(this.page)?.values() ?? [])] : [];
      this.frame = {
        pageId: this.page,
        pageIndex: this.page !== null ? this.order.indexOf(this.page) : -1,
        scene: { elements: els.sort(byIndex), files: this.files },
      };
    }
    return this.frame;
  }
}
