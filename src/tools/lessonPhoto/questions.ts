import type { ClozeQuestion } from './outline';

/** The draft questions of the last lesson made from a photo, offered in the Quiz tool */
const KEY = 'boardx.lesson.questions';

export function saveLessonQuestions(questions: readonly ClozeQuestion[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(questions));
  } catch {
    // Storage full or blocked: the questions are still on the board
  }
}

export function lessonQuestions(): ClozeQuestion[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (q): q is ClozeQuestion => typeof q?.question === 'string' && typeof q?.answer === 'string',
    );
  } catch {
    return [];
  }
}
