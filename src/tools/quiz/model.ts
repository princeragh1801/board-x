/**
 * Quizzes, polls and exit tickets (T21). One activity runs at a time; students answer on their
 * own devices. Pure logic: checking answers, tallying results and building reports.
 */

export type ActivityKind = 'mcq' | 'tf' | 'fill' | 'poll' | 'exit';

/** What a student sees. `correct` is only filled in once the teacher reveals it. */
export interface Activity {
  id: string;
  kind: ActivityKind;
  question: string;
  /** Choice texts for mcq and poll (true/false uses translated labels) */
  options: string[];
  state: 'open' | 'closed';
  /** Results are shown to everyone (board and students) */
  showResults: boolean;
  /** The correct answer is shown */
  revealed: boolean;
  correct?: AnswerKey;
  startedAt: number;
}

/** mcq/tf: index of the right option; fill: accepted answers */
export type AnswerKey = number | string[];

export interface Answer {
  name: string;
  at: number;
  /** mcq, tf, poll */
  choice?: number;
  /** fill, exit */
  text?: string;
  /** exit: how well I understood, 1–5 */
  rating?: number;
}

export interface ActivityDraft {
  kind: ActivityKind;
  question: string;
  options: string[];
  correct?: AnswerKey;
}

export const MAX_OPTIONS = 6;
export const OPTION_LETTERS = 'ABCDEF';

export function hasChoices(kind: ActivityKind): boolean {
  return kind === 'mcq' || kind === 'tf' || kind === 'poll';
}

export function isGraded(kind: ActivityKind): boolean {
  return kind === 'mcq' || kind === 'tf' || kind === 'fill';
}

export function optionCount(a: Pick<Activity, 'kind' | 'options'>): number {
  return a.kind === 'tf' ? 2 : a.options.length;
}

export type DraftProblem = 'question' | 'options' | 'correct' | 'accepted';

/** What's missing before a draft can start; empty when it is ready. */
export function draftProblems(d: ActivityDraft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  if (!d.question.trim() && d.kind !== 'exit') problems.push('question');
  if (d.kind === 'mcq' || d.kind === 'poll') {
    const filled = d.options.filter((o) => o.trim());
    if (filled.length < 2 || filled.length !== d.options.length) problems.push('options');
  }
  if (d.kind === 'mcq' || d.kind === 'tf') {
    const n = d.kind === 'tf' ? 2 : d.options.length;
    if (typeof d.correct !== 'number' || d.correct < 0 || d.correct >= n) problems.push('correct');
  }
  if (d.kind === 'fill') {
    const accepted = Array.isArray(d.correct) ? d.correct.filter((a) => a.trim()) : [];
    if (!accepted.length) problems.push('accepted');
  }
  return problems;
}

/** "  The  Sun " and "the sun" are the same answer. */
export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/** Accepted answers typed as "photosynthesis, photo synthesis" */
export function parseAccepted(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Right, wrong, or not graded (polls, exit tickets, or no answer key). */
export function isCorrect(
  kind: ActivityKind,
  key: AnswerKey | undefined,
  answer: Answer,
): boolean | null {
  if (!isGraded(kind) || key === undefined) return null;
  if (kind === 'fill') {
    if (!Array.isArray(key) || answer.text === undefined) return false;
    const given = normalizeText(answer.text);
    return key.some((k) => normalizeText(k) === given);
  }
  return typeof key === 'number' && answer.choice === key;
}

/** Only well-formed answers count (a device could send anything). */
export function validAnswer(a: Pick<Activity, 'kind' | 'options'>, answer: Answer): boolean {
  if (typeof answer !== 'object' || !answer) return false;
  if (hasChoices(a.kind)) {
    return (
      Number.isInteger(answer.choice) && answer.choice! >= 0 && answer.choice! < optionCount(a)
    );
  }
  if (a.kind === 'fill') return typeof answer.text === 'string' && answer.text.trim().length > 0;
  return Number.isInteger(answer.rating) && answer.rating! >= 1 && answer.rating! <= 5;
}

export interface Results {
  answered: number;
  /** mcq, tf, poll: answers per option */
  counts: number[];
  /** fill: different answers, most common first */
  groups: { text: string; count: number; correct: boolean | null }[];
  /** exit: answers per rating 1–5, the average, and the written answers */
  ratings: number[];
  averageRating: number | null;
  texts: string[];
  /** Graded and an answer key is known */
  correct: number | null;
}

export function tally(
  a: Pick<Activity, 'kind' | 'options'>,
  key: AnswerKey | undefined,
  answers: readonly Answer[],
): Results {
  const valid = answers.filter((ans) => validAnswer(a, ans));
  const counts = new Array<number>(hasChoices(a.kind) ? optionCount(a) : 0).fill(0);
  const ratings = [0, 0, 0, 0, 0];
  const groups = new Map<string, { text: string; count: number; correct: boolean | null }>();
  const texts: string[] = [];
  let correct = 0;
  let ratingSum = 0;
  for (const ans of valid) {
    if (hasChoices(a.kind)) counts[ans.choice!] += 1;
    if (a.kind === 'fill') {
      const norm = normalizeText(ans.text!);
      const g = groups.get(norm);
      if (g) g.count += 1;
      else
        groups.set(norm, {
          text: ans.text!.trim(),
          count: 1,
          correct: isCorrect(a.kind, key, ans),
        });
    }
    if (a.kind === 'exit') {
      ratings[ans.rating! - 1] += 1;
      ratingSum += ans.rating!;
      if (ans.text?.trim()) texts.push(ans.text.trim());
    }
    if (isCorrect(a.kind, key, ans)) correct += 1;
  }
  const graded = isGraded(a.kind) && key !== undefined;
  return {
    answered: valid.length,
    counts,
    groups: [...groups.values()].sort((x, y) => y.count - x.count || x.text.localeCompare(y.text)),
    ratings,
    averageRating: a.kind === 'exit' && valid.length ? ratingSum / valid.length : null,
    texts,
    correct: graded ? correct : null,
  };
}

/** A finished activity kept on the teacher's device for reports. */
export interface ActivityRecord {
  activity: Activity;
  key?: AnswerKey;
  answers: Record<string, Answer>;
  endedAt: number;
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface CsvLabels {
  header: string[];
  kinds: Record<ActivityKind, string>;
  yes: string;
  no: string;
  trueLabel: string;
  falseLabel: string;
}

/** One row per student answer, for opening in a spreadsheet. */
export function reportCsv(records: readonly ActivityRecord[], labels: CsvLabels): string {
  const rows: (string | number)[][] = [labels.header];
  for (const r of records) {
    const { activity: a } = r;
    const date = new Date(a.startedAt).toISOString().slice(0, 16).replace('T', ' ');
    const entries = Object.values(r.answers).sort((x, y) => x.name.localeCompare(y.name));
    for (const ans of entries) {
      if (!validAnswer(a, ans)) continue;
      const answerText =
        a.kind === 'tf'
          ? ans.choice === 0
            ? labels.trueLabel
            : labels.falseLabel
          : hasChoices(a.kind)
            ? `${OPTION_LETTERS[ans.choice!]}: ${a.options[ans.choice!]}`
            : a.kind === 'exit'
              ? `${ans.rating}/5${ans.text?.trim() ? ` ${ans.text.trim()}` : ''}`
              : ans.text!.trim();
      const right = isCorrect(a.kind, r.key, ans);
      rows.push([
        date,
        a.question,
        labels.kinds[a.kind],
        ans.name,
        answerText,
        right === null ? '' : right ? labels.yes : labels.no,
      ]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

export function newActivityId(): string {
  return `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
