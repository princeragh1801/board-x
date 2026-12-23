import { useState } from 'react';
import { useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import {
  MAX_OPTIONS,
  OPTION_LETTERS,
  draftProblems,
  parseAccepted,
  type ActivityDraft,
  type ActivityKind,
} from './model';
import { KIND_LABELS, PROBLEM_LABELS } from './labels';

const KINDS: ActivityKind[] = ['mcq', 'tf', 'fill', 'poll', 'exit'];

/** Write a question for the class and start it. */
export function QuizComposer({
  suggestions = [],
  onStart,
  onReports,
  onClose,
}: {
  /** Fill-in-the-blank questions drafted by "Lesson from textbook photo", to use in one tap */
  suggestions?: readonly { question: string; answer: string }[];
  onStart: (draft: ActivityDraft) => void;
  onReports: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState<ActivityKind>('mcq');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correct, setCorrect] = useState<number | undefined>(undefined);
  const [accepted, setAccepted] = useState('');
  const [tried, setTried] = useState(false);

  const choices = kind === 'mcq' || kind === 'poll';
  const draft: ActivityDraft = {
    kind,
    question: kind === 'exit' && !question.trim() ? t('quiz.exit.question') : question,
    options: choices ? options : [],
    correct:
      kind === 'fill'
        ? parseAccepted(accepted)
        : kind === 'mcq' || kind === 'tf'
          ? correct
          : undefined,
  };
  const problems = draftProblems(draft);

  const chooseKind = (k: ActivityKind) => {
    setKind(k);
    setCorrect(undefined);
    setTried(false);
  };
  const setOption = (i: number, text: string) =>
    setOptions((prev) => prev.map((o, j) => (j === i ? text : o)));
  const removeOption = (i: number) => {
    setOptions((prev) => prev.filter((_, j) => j !== i));
    setCorrect((c) => (c === undefined || c === i ? undefined : c > i ? c - 1 : c));
  };
  const start = () => {
    setTried(true);
    if (!problems.length) onStart(draft);
  };

  return (
    <Dialog title={t('quiz.title')} testId="quiz-composer" onClose={onClose}>
      <div className="bx-quiz-kinds" role="radiogroup" aria-label={t('quiz.kind')}>
        {KINDS.map((k) => (
          <button
            key={k}
            role="radio"
            aria-checked={kind === k}
            className={`bx-btn bx-quiz-kind ${kind === k ? 'is-active' : ''}`}
            onClick={() => chooseKind(k)}
          >
            {t(KIND_LABELS[k])}
          </button>
        ))}
      </div>

      {suggestions.length > 0 && (
        <details className="bx-quiz-suggestions" data-testid="quiz-suggestions">
          <summary>{t('quiz.fromLesson')}</summary>
          {suggestions.map((s, i) => (
            <button
              key={i}
              className="bx-btn bx-btn--text bx-quiz-suggestion"
              onClick={() => {
                chooseKind('fill');
                setQuestion(s.question);
                setAccepted(s.answer);
              }}
            >
              {s.question}
            </button>
          ))}
        </details>
      )}

      <label className="bx-field">
        {kind === 'exit' ? t('quiz.questionOptional') : t('quiz.question')}
        <textarea
          rows={2}
          value={question}
          placeholder={kind === 'exit' ? t('quiz.exit.question') : undefined}
          onChange={(e) => setQuestion(e.target.value)}
          data-testid="quiz-question"
        />
      </label>

      {choices && (
        <fieldset className="bx-quiz-options">
          <legend>{kind === 'mcq' ? t('quiz.optionsPickCorrect') : t('quiz.options')}</legend>
          {options.map((o, i) => (
            <div className="bx-quiz-option" key={i}>
              <span className="bx-quiz-letter" aria-hidden="true">
                {OPTION_LETTERS[i]}
              </span>
              <input
                className="bx-quiz-option__text"
                value={o}
                onChange={(e) => setOption(i, e.target.value)}
                aria-label={t('quiz.optionN', { letter: OPTION_LETTERS[i] })}
              />
              {kind === 'mcq' && (
                <button
                  className={`bx-btn bx-quiz-correct ${correct === i ? 'is-active' : ''}`}
                  role="radio"
                  aria-checked={correct === i}
                  aria-label={t('quiz.markCorrect', { letter: OPTION_LETTERS[i] })}
                  onClick={() => setCorrect(i)}
                >
                  <Icon name="check" />
                </button>
              )}
              {options.length > 2 && (
                <button
                  className="bx-btn"
                  aria-label={t('quiz.removeOption', { letter: OPTION_LETTERS[i] })}
                  onClick={() => removeOption(i)}
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
          ))}
          {options.length < MAX_OPTIONS && (
            <button className="bx-btn bx-btn--text" onClick={() => setOptions((p) => [...p, ''])}>
              <Icon name="plus" />
              {t('quiz.addOption')}
            </button>
          )}
        </fieldset>
      )}

      {kind === 'tf' && (
        <div className="bx-quiz-tf" role="radiogroup" aria-label={t('quiz.correctAnswer')}>
          {[t('quiz.true'), t('quiz.false')].map((label, i) => (
            <button
              key={i}
              role="radio"
              aria-checked={correct === i}
              className={`bx-btn bx-quiz-kind ${correct === i ? 'is-active' : ''}`}
              onClick={() => setCorrect(i)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {kind === 'fill' && (
        <label className="bx-field">
          {t('quiz.accepted')}
          <input value={accepted} onChange={(e) => setAccepted(e.target.value)} />
        </label>
      )}

      {kind === 'exit' && <p className="bx-share__help">{t('quiz.exit.help')}</p>}
      {kind === 'poll' && <p className="bx-share__help">{t('quiz.poll.help')}</p>}

      {tried && problems.length > 0 && (
        <div role="alert">
          <ul className="bx-quiz-problems">
            {problems.map((p) => (
              <li key={p}>{t(PROBLEM_LABELS[p])}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="bx-share__actions bx-quiz-actions">
        <button className="bx-btn bx-btn--text" onClick={onReports}>
          <Icon name="grid" />
          {t('quiz.reports')}
        </button>
        <button className="bx-btn bx-btn--primary" onClick={start} data-testid="quiz-start">
          <Icon name="play" />
          {t('quiz.start')}
        </button>
      </div>
    </Dialog>
  );
}
