import * as Y from 'yjs';
import { persistToIndexedDb, type Persistence } from '../../storage/persistence';

export interface ClassList {
  id: string;
  name: string;
  names: string[];
  updatedAt: number;
}

export const CLASS_LISTS_DB = 'boardx-class-lists';

/** Turn pasted text (one name per line, or comma-separated) into a clean list of names. */
export function parseNames(text: string): string[] {
  return text
    .split(/[\n,;\t]+/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

/**
 * Class lists live in their own Yjs document, separate from any board, so a teacher's classes are
 * there on every board and are saved offline in IndexedDB (and can sync later, T19).
 */
export class ClassListStore {
  readonly doc: Y.Doc;
  private readonly map: Y.Map<ClassList>;
  private snapshot: ClassList[] = [];
  private listeners = new Set<() => void>();

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.map = doc.getMap<ClassList>('classLists');
    this.refresh();
    this.map.observe(() => {
      this.refresh();
      this.listeners.forEach((l) => l());
    });
  }

  private refresh() {
    this.snapshot = [...this.map.values()].sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    );
  }

  /** Stable snapshot (same array until something changes), for useSyncExternalStore. */
  lists(): ClassList[] {
    return this.snapshot;
  }

  get(id: string): ClassList | undefined {
    return this.map.get(id);
  }

  save(list: { id?: string; name: string; names: string[] }): ClassList {
    const id = list.id ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const saved: ClassList = {
      id,
      name: list.name.trim(),
      names: list.names.map((n) => n.trim()).filter(Boolean),
      updatedAt: Date.now(),
    };
    this.map.set(id, saved);
    return saved;
  }

  remove(id: string): void {
    this.map.delete(id);
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
}

let shared: { store: ClassListStore; persistence: Persistence } | null = null;

/** The app-wide class list store, persisted to IndexedDB on first use. */
export function sharedClassLists(): ClassListStore {
  if (!shared) {
    const store = new ClassListStore();
    shared = { store, persistence: persistToIndexedDb(store.doc, CLASS_LISTS_DB) };
  }
  return shared.store;
}

/** For tests: forget the shared store. */
export async function resetSharedClassLists(): Promise<void> {
  if (shared) await shared.persistence.destroy();
  shared = null;
}
