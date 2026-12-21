import * as Y from 'yjs';
import {
  newActivityId,
  validAnswer,
  type Activity,
  type ActivityDraft,
  type Answer,
  type AnswerKey,
} from './model';

/** The class's activity room: the board's join code with "-C" (so it follows the live board). */
export function classRoom(code: string): string {
  return `${code}-C`;
}

/**
 * The activity shared with the class: the question that is running and everyone's answers.
 *
 *   current: Y.Map   activity: Activity | null (written by the teacher only)
 *   answers: Y.Map   activity id → Y.Map(student id → Answer); each student writes only their own
 *                    entry, so 40 students answering at the same moment never conflict
 *
 * The answer key is not in here until the teacher reveals it.
 */
export class ClassChannel {
  readonly doc: Y.Doc;
  private readonly current: Y.Map<Activity | null>;
  private readonly answerMaps: Y.Map<Y.Map<Answer>>;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.current = doc.getMap('current');
    this.answerMaps = doc.getMap('answers');
  }

  activity(): Activity | null {
    return this.current.get('activity') ?? null;
  }

  // --- teacher ----------------------------------------------------------------------------

  /** Start a question for the class (replaces any finished one). */
  start(draft: ActivityDraft, now: number = Date.now()): Activity {
    const activity: Activity = {
      id: newActivityId(),
      kind: draft.kind,
      question: draft.question.trim(),
      options:
        draft.kind === 'mcq' || draft.kind === 'poll' ? draft.options.map((o) => o.trim()) : [],
      state: 'open',
      showResults: false,
      revealed: false,
      startedAt: now,
    };
    this.doc.transact(() => {
      const old = this.activity();
      if (old) this.answerMaps.delete(old.id); // answers live on in the teacher's reports
      this.answerMaps.set(activity.id, new Y.Map<Answer>());
      this.current.set('activity', activity);
    });
    return activity;
  }

  private patch(change: Partial<Activity>): void {
    const a = this.activity();
    if (a) this.current.set('activity', { ...a, ...change });
  }

  setShowResults(show: boolean): void {
    this.patch({ showResults: show });
  }

  reveal(key: AnswerKey | undefined): void {
    this.patch({ revealed: true, correct: key });
  }

  close(): void {
    this.patch({ state: 'closed' });
  }

  /** Take the finished activity off everyone's screen. */
  clear(): void {
    const a = this.activity();
    this.doc.transact(() => {
      if (a) this.answerMaps.delete(a.id);
      this.current.set('activity', null);
    });
  }

  // --- student ----------------------------------------------------------------------------

  /** Send (or change) this student's answer while the question is open. */
  submit(studentId: string, answer: Answer): boolean {
    const a = this.activity();
    const map = a && this.answerMaps.get(a.id);
    if (!a || !map || a.state !== 'open' || !validAnswer(a, answer)) return false;
    map.set(studentId, answer);
    return true;
  }

  // --- both -------------------------------------------------------------------------------

  answers(activityId: string): Record<string, Answer> {
    return Object.fromEntries(this.answerMaps.get(activityId)?.entries() ?? []);
  }

  answerOf(activityId: string, studentId: string): Answer | undefined {
    return this.answerMaps.get(activityId)?.get(studentId);
  }

  onChange(cb: () => void): () => void {
    const handler = () => cb();
    this.doc.on('update', handler);
    return () => this.doc.off('update', handler);
  }
}
