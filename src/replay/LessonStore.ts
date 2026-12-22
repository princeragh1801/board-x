import type { Lesson } from './lesson';

/** Recorded lessons on this device (IndexedDB: the voice can be large, so not in Yjs). */
export class LessonStore {
  private db: Promise<IDBDatabase>;
  private listeners = new Set<() => void>();
  private cache: Lesson[] | null = null;

  constructor(name = 'boardx-lessons') {
    this.db = new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('lessons', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async run<T>(
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const req = fn(db.transaction('lessons', mode).objectStore('lessons'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private changed(): void {
    this.cache = null;
    this.listeners.forEach((l) => l());
  }

  async save(lesson: Lesson): Promise<void> {
    await this.run('readwrite', (s) => s.put(lesson));
    this.changed();
  }

  async get(id: string): Promise<Lesson | undefined> {
    return this.run('readonly', (s) => s.get(id) as IDBRequest<Lesson | undefined>);
  }

  async delete(id: string): Promise<void> {
    await this.run('readwrite', (s) => s.delete(id));
    this.changed();
  }

  /** Newest first */
  async list(): Promise<Lesson[]> {
    if (!this.cache) {
      const all = await this.run('readonly', (s) => s.getAll() as IDBRequest<Lesson[]>);
      this.cache = all.sort((a, b) => b.createdAt - a.createdAt);
    }
    return this.cache;
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}

let shared: LessonStore | null = null;
export function sharedLessonStore(): LessonStore {
  shared ??= new LessonStore();
  return shared;
}
