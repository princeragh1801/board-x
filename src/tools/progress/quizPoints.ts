import { useEffect } from 'react';
import type { ClassList } from '../classroom/ClassListStore';
import { lastClassListId } from '../classroom/ClassListPicker';
import { sharedClassLists } from '../classroom/ClassListStore';
import type { ActivityRecord } from '../quiz/model';
import type { QuizHistory } from '../quiz/QuizHistory';
import { quizSource, quizWinners } from './model';
import { sharedProgress, sharedProgressReady, type ProgressStore } from './ProgressStore';

/**
 * One point for each right answer, for students on the class list. Each question counts once
 * per student, and only questions finished after progress started for the class count.
 * Returns how many points were given.
 */
export function awardQuizPoints(
  store: ProgressStore,
  records: readonly ActivityRecord[],
  list: ClassList,
): number {
  const p = store.get(list.id);
  if (!p || !p.quizPoints) return 0;
  const awards = records
    .filter((r) => r.endedAt >= p.since)
    .flatMap((r) =>
      quizWinners(r, list.names).map((student) => ({
        student,
        points: 1,
        source: quizSource(r.activity.id),
      })),
    );
  return store.awardAll(list.id, awards).length;
}

/** The class chosen in the classroom tools, as the name picker shows it. */
function currentClass(): ClassList | null {
  const lists = sharedClassLists().lists();
  return lists.find((l) => l.id === lastClassListId()) ?? lists[0] ?? null;
}

/** Give class points whenever a quiz question is closed (teacher's device only). */
export function useQuizPoints(history: QuizHistory | null): void {
  useEffect(() => {
    if (!history) return;
    let ready = false;
    let cancelled = false;
    const run = () => {
      const list = ready && !cancelled ? currentClass() : null;
      if (list) awardQuizPoints(sharedProgress(), history.list(), list);
    };
    void sharedProgressReady().then(() => {
      ready = true;
      run();
    });
    const off = history.onChange(run);
    return () => {
      cancelled = true;
      off();
    };
  }, [history]);
}
