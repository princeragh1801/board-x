import * as Y from 'yjs';
import type { ActivityRecord, AnswerKey } from './model';

/**
 * Kept only on the teacher's device: answer keys of running questions and the record of every
 * finished one (for reports). Never synced, so students can't read the answers in advance.
 */
export class QuizHistory {
  readonly doc: Y.Doc;
  private readonly keys: Y.Map<AnswerKey>;
  private readonly records: Y.Array<ActivityRecord>;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.keys = doc.getMap('keys');
    this.records = doc.getArray('records');
  }

  setKey(activityId: string, key: AnswerKey | undefined): void {
    if (key === undefined) this.keys.delete(activityId);
    else this.keys.set(activityId, key);
  }

  key(activityId: string): AnswerKey | undefined {
    return this.keys.get(activityId);
  }

  /** Save a finished activity (again: the latest answers replace an earlier save). */
  save(record: ActivityRecord): void {
    this.doc.transact(() => {
      const i = this.records.toArray().findIndex((r) => r.activity.id === record.activity.id);
      if (i >= 0) this.records.delete(i, 1);
      this.records.push([record]);
    });
  }

  /** Newest first. */
  list(): ActivityRecord[] {
    return this.records.toArray().slice().reverse();
  }

  remove(activityId: string): void {
    const i = this.records.toArray().findIndex((r) => r.activity.id === activityId);
    if (i >= 0) this.records.delete(i, 1);
  }

  clear(): void {
    this.records.delete(0, this.records.length);
  }

  onChange(cb: () => void): () => void {
    const handler = () => cb();
    this.doc.on('update', handler);
    return () => this.doc.off('update', handler);
  }
}
