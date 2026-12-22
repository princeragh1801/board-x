import * as Y from 'yjs';
import { persistToIndexedDb, type Persistence } from '../../storage/persistence';
import { dayKey, newProgress, type ClassProgress, type House, type PointEvent } from './model';

export const PROGRESS_DB = 'boardx-progress';

type Meta = Omit<ClassProgress, 'events'>;
type StoredEvent = PointEvent & { classId: string };

export interface Award {
  points: number;
  house?: string;
  student?: string;
  source?: string;
}

/**
 * Class progress lives in its own Yjs document, apart from any board, so points carry across
 * lessons and boards. It is saved on the device (IndexedDB) and works offline.
 */
export class ProgressStore {
  readonly doc: Y.Doc;
  private readonly meta: Y.Map<Meta>;
  private readonly events: Y.Array<StoredEvent>;
  private readonly cache = new Map<string, ClassProgress>();
  private listeners = new Set<() => void>();

  constructor(
    doc: Y.Doc = new Y.Doc(),
    private readonly now: () => number = Date.now,
  ) {
    this.doc = doc;
    this.meta = doc.getMap<Meta>('classes');
    this.events = doc.getArray<StoredEvent>('events');
    doc.on('update', () => {
      this.cache.clear();
      this.listeners.forEach((l) => l());
    });
  }

  /** This class's progress (the same object until something changes), or null if not started. */
  get(classId: string): ClassProgress | null {
    const cached = this.cache.get(classId);
    if (cached) return cached;
    const meta = this.meta.get(classId);
    if (!meta) return null;
    const events = this.events
      .toArray()
      .filter((e) => e.classId === classId)
      .map(({ classId: _c, ...e }) => e);
    const p = { ...meta, events };
    this.cache.set(classId, p);
    return p;
  }

  /** Start keeping progress for a class (no-op if it already has some). */
  start(classId: string): ClassProgress {
    if (!this.meta.has(classId)) {
      const { events: _e, ...meta } = newProgress(classId, this.now());
      this.meta.set(classId, meta);
    }
    return this.get(classId)!;
  }

  private update(classId: string, change: (m: Meta) => Meta) {
    const m = this.meta.get(classId);
    if (m) this.meta.set(classId, change(m));
  }

  award(classId: string, a: Award): PointEvent | null {
    const p = this.start(classId);
    if (a.source && p.events.some((e) => e.source === a.source && e.student === a.student))
      return null;
    const at = this.now();
    const house = a.house ?? (a.student ? p.members[a.student] : undefined);
    const event: PointEvent = {
      id: `p${at.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at,
      day: dayKey(at),
      points: a.points,
      ...(house ? { house } : {}),
      ...(a.student ? { student: a.student } : {}),
      ...(a.source ? { source: a.source } : {}),
    };
    this.events.push([{ ...event, classId }]);
    return event;
  }

  /** Give several awards as one change. */
  awardAll(classId: string, awards: readonly Award[]): PointEvent[] {
    const out: PointEvent[] = [];
    this.doc.transact(() => {
      for (const a of awards) {
        const e = this.award(classId, a);
        if (e) out.push(e);
      }
    });
    return out;
  }

  /** Take back the class's most recent award. */
  undoLast(classId: string): PointEvent | null {
    const all = this.events.toArray();
    for (let i = all.length - 1; i >= 0; i--) {
      if (all[i].classId !== classId) continue;
      const { classId: _c, ...e } = all[i];
      this.events.delete(i, 1);
      return e;
    }
    return null;
  }

  renameHouse(classId: string, houseId: string, name: string): void {
    this.update(classId, (m) => ({
      ...m,
      houses: m.houses.map((h: House) => (h.id === houseId ? { ...h, name: name.trim() } : h)),
    }));
  }

  setMembers(classId: string, members: Record<string, string>): void {
    this.update(classId, (m) => ({ ...m, members }));
  }

  setMember(classId: string, name: string, houseId: string): void {
    this.update(classId, (m) => ({ ...m, members: { ...m.members, [name]: houseId } }));
  }

  setQuizPoints(classId: string, on: boolean): void {
    this.update(classId, (m) => ({ ...m, quizPoints: on }));
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
}

let shared: { store: ProgressStore; persistence: Persistence } | null = null;

/** The app-wide progress store, persisted to IndexedDB on first use. */
export function sharedProgress(): ProgressStore {
  if (!shared) {
    const store = new ProgressStore();
    shared = { store, persistence: persistToIndexedDb(store.doc, PROGRESS_DB) };
  }
  return shared.store;
}

/** Resolves once the shared store has loaded what was saved on this device. */
export function sharedProgressReady(): Promise<void> {
  sharedProgress();
  return shared!.persistence.ready;
}

/** For tests: forget the shared store. */
export async function resetSharedProgress(): Promise<void> {
  if (shared) await shared.persistence.destroy();
  shared = null;
}
