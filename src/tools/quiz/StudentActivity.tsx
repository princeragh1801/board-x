import { useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { hasChoices, isCorrect, type Activity, type Answer } from './model';
import { optionLabels } from './labels';
import { ActivityResults } from './ActivityCard';
import { setStudentName, studentName } from './hooks';

/** A student's answer sheet for the question the teacher started. */
export function StudentActivity({
  activity,
  mine,
  answers,
  onAnswer,
}: {
  activity: Activity;
  mine: Answer | undefined;
  answers: Answer[];
  onAnswer: (answer: Omit<Answer, 'name' | 'at'> & { name: string }) => void;
}) {
  const t = useT();
  const [name, setName] = useState(studentName);
  const [named, setNamed] = useState(() => !!studentName());
  const [text, setText] = useState(mine?.text ?? '');
  const [rating, setRating] = useState<number | undefined>(mine?.rating);
  const [minimised, setMinimised] = useState(false);
  const open = activity.state === 'open';
  const labels = optionLabels(activity, t);

  if (minimised) {
    return (
      <button className="bx-student bx-student--pill bx-panel" onClick={() => setMinimised(false)}>
        <Icon name="check" />
        {t(mine ? 'quiz.student.reopenAnswered' : 'quiz.student.reopen')}
      </button>
    );
  }

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setStudentName(name);
    setNamed(true);
  };

  const send = (answer: Omit<Answer, 'name' | 'at'>) => onAnswer({ ...answer, name: name.trim() });

  const right = activity.revealed && mine ? isCorrect(activity.kind, activity.correct, mine) : null;

  return (
    <section
      className="bx-student bx-panel"
      aria-label={t('quiz.student.title')}
      data-testid="student-activity"
    >
      <header className="bx-student__head">
        <h2>{t('quiz.student.title')}</h2>
        <button
          className="bx-btn"
          onClick={() => setMinimised(true)}
          aria-label={t('quiz.student.hide')}
        >
          <Icon name="chevronDown" />
        </button>
      </header>

      {!named ? (
        <form className="bx-join" onSubmit={saveName}>
          <label className="bx-field">
            {t('quiz.student.name')}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="given-name"
              autoFocus
            />
          </label>
          <button className="bx-btn bx-btn--primary" type="submit" disabled={!name.trim()}>
            {t('quiz.student.continue')}
          </button>
        </form>
      ) : (
        <>
          <p className="bx-student__question">{activity.question}</p>

          {hasChoices(activity.kind) && (
            <div className="bx-student__choices">
              {labels.map((label, i) => (
                <button
                  key={i}
                  className={`bx-btn bx-student__choice ${mine?.choice === i ? 'is-active' : ''}`}
                  aria-pressed={mine?.choice === i}
                  disabled={!open}
                  onClick={() => send({ choice: i })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {activity.kind === 'fill' && (
            <form
              className="bx-join"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) send({ text });
              }}
            >
              <label className="bx-field">
                {t('quiz.student.yourAnswer')}
                <input value={text} onChange={(e) => setText(e.target.value)} disabled={!open} />
              </label>
              <button
                className="bx-btn bx-btn--primary"
                type="submit"
                disabled={!open || !text.trim()}
              >
                {t('quiz.student.send')}
              </button>
            </form>
          )}

          {activity.kind === 'exit' && (
            <form
              className="bx-join"
              onSubmit={(e) => {
                e.preventDefault();
                if (rating) send({ rating, text });
              }}
            >
              <div
                className="bx-student__ratings"
                role="radiogroup"
                aria-label={t('quiz.exit.scale')}
              >
                {[1, 2, 3, 4, 5].map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={rating === r}
                    className={`bx-btn bx-student__rating ${rating === r ? 'is-active' : ''}`}
                    disabled={!open}
                    onClick={() => setRating(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <p className="bx-share__help">{t('quiz.exit.scale')}</p>
              <label className="bx-field">
                {t('quiz.exit.learned')}
                <input value={text} onChange={(e) => setText(e.target.value)} disabled={!open} />
              </label>
              <button className="bx-btn bx-btn--primary" type="submit" disabled={!open || !rating}>
                {t('quiz.student.send')}
              </button>
            </form>
          )}

          <p className="bx-student__status" role="status" data-testid="student-status">
            {right === true
              ? t('quiz.student.right')
              : right === false
                ? t('quiz.student.wrong')
                : !open
                  ? t('quiz.student.closed')
                  : mine
                    ? t('quiz.student.sent')
                    : ''}
          </p>
          {activity.showResults && (
            <ActivityResults activity={activity} answers={answers} answerKey={activity.correct} />
          )}
        </>
      )}
    </section>
  );
}
