import type { MessageKey } from '../../i18n';
import { OPTION_LETTERS, type Activity, type ActivityKind, type DraftProblem } from './model';

export const KIND_LABELS: Record<ActivityKind, MessageKey> = {
  mcq: 'quiz.kind.mcq',
  tf: 'quiz.kind.tf',
  fill: 'quiz.kind.fill',
  poll: 'quiz.kind.poll',
  exit: 'quiz.kind.exit',
};

export const PROBLEM_LABELS: Record<DraftProblem, MessageKey> = {
  question: 'quiz.problem.question',
  options: 'quiz.problem.options',
  correct: 'quiz.problem.correct',
  accepted: 'quiz.problem.accepted',
};

/** "A. Venus" for choices; translated True/False for true-or-false questions. */
export function optionLabels(
  a: Pick<Activity, 'kind' | 'options'>,
  t: (key: MessageKey) => string,
): string[] {
  if (a.kind === 'tf') return [t('quiz.true'), t('quiz.false')];
  return a.options.map((o, i) => `${OPTION_LETTERS[i]}. ${o}`);
}
