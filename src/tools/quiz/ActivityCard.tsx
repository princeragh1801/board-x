import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';
import { Widget } from '../classroom/Widget';
import type { SyncConnection } from '../../sync/SyncConnection';
import { useSyncState } from '../../ui/LiveBoard';
import {
  hasChoices,
  isGraded,
  optionCount,
  tally,
  type Activity,
  type Answer,
  type AnswerKey,
} from './model';

/** Answer cards have four edges, so they work for questions with up to four choices. */
export function canScan(a: Pick<Activity, 'kind' | 'options'>): boolean {
  return hasChoices(a.kind) && optionCount(a) <= 4;
}
import { KIND_LABELS, optionLabels } from './labels';
import { ResultBars } from './ResultBars';

export interface ActivityControls {
  showResults: (show: boolean) => void;
  reveal: () => void;
  close: () => void;
  finish: () => void;
  /** Share the board so students can answer on phones (offered while it isn't live) */
  letPhonesAnswer?: () => void;
  /** Read students' answer cards with the camera (offered for questions with up to 4 choices) */
  scanCards?: () => void;
}

/** Results of a question, shaped for its kind (shared by the board card and students' screens). */
export function ActivityResults({
  activity,
  answers,
  answerKey,
}: {
  activity: Activity;
  answers: Answer[];
  answerKey: AnswerKey | undefined;
}) {
  const t = useT();
  const results = tally(activity, answerKey, answers);
  const revealedKey = activity.revealed ? answerKey : undefined;
  if (hasChoices(activity.kind)) {
    return (
      <ResultBars
        labels={optionLabels(activity, t)}
        counts={results.counts}
        correct={typeof revealedKey === 'number' ? revealedKey : undefined}
      />
    );
  }
  if (activity.kind === 'fill') {
    const shown = tally(activity, revealedKey, answers).groups.slice(0, 8);
    return (
      <ul className="bx-quiz-groups" data-testid="fill-groups">
        {shown.map((g) => (
          <li key={g.text} className={g.correct ? 'is-correct' : ''}>
            {g.correct && <Icon name="check" />}
            <span>{g.text}</span>
            <strong>{g.count}</strong>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="bx-quiz-exit" data-testid="exit-results">
      <p className="bx-quiz-exit__avg">
        {results.averageRating === null
          ? t('quiz.noAnswers')
          : t('quiz.exit.average', { avg: results.averageRating.toFixed(1) })}
      </p>
      <ResultBars labels={['1', '2', '3', '4', '5']} counts={results.ratings} />
      {results.texts.length > 0 && (
        <ul className="bx-quiz-texts">
          {results.texts.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The question on the board: big enough to read from the back, with the teacher's controls. */
export function ActivityCard({
  activity,
  answers,
  answerKey,
  sync,
  controls,
  zIndex,
  onFocus,
}: {
  activity: Activity;
  answers: Answer[];
  answerKey: AnswerKey | undefined;
  sync: SyncConnection | null;
  controls: ActivityControls;
  zIndex: number;
  onFocus: () => void;
}) {
  const t = useT();
  const { others } = useSyncState(sync);
  const open = activity.state === 'open';
  const labels = optionLabels(activity, t);
  const canReveal = isGraded(activity.kind) && answerKey !== undefined && !activity.revealed;
  return (
    <Widget
      id="quiz"
      title={KIND_LABELS[activity.kind]}
      icon="check"
      width={Math.min(620, window.innerWidth - 32)}
      initial={{ x: Math.max(16, window.innerWidth / 2 - 310), y: 24 }}
      onClose={controls.finish}
      onFocus={onFocus}
      zIndex={zIndex}
    >
      <div className="bx-quiz-card" data-testid="activity-card" data-state={activity.state}>
        <p className="bx-quiz-card__question">{activity.question}</p>
        {hasChoices(activity.kind) && !activity.showResults && (
          <ol className="bx-quiz-card__options">
            {labels.map((label, i) => (
              <li key={i}>{label}</li>
            ))}
          </ol>
        )}
        {activity.showResults && (
          <ActivityResults activity={activity} answers={answers} answerKey={answerKey} />
        )}
        <p className="bx-quiz-card__count" role="status" data-testid="answered-count">
          {t('quiz.answered', { n: answers.length, joined: others })}
          {!open && ` · ${t('quiz.closed')}`}
        </p>
        <div className="bx-share__actions">
          <button
            className="bx-btn bx-btn--text"
            onClick={() => controls.showResults(!activity.showResults)}
            aria-pressed={activity.showResults}
          >
            <Icon name="grid" />
            {t('quiz.showResults')}
          </button>
          {canReveal && (
            <button className="bx-btn bx-btn--text" onClick={controls.reveal}>
              <Icon name="check" />
              {t('quiz.reveal')}
            </button>
          )}
          {open && controls.scanCards && canScan(activity) && (
            <button className="bx-btn bx-btn--text" onClick={controls.scanCards}>
              <Icon name="qr" />
              {t('cards.scan')}
            </button>
          )}
          {open && controls.letPhonesAnswer && (
            <button className="bx-btn bx-btn--text" onClick={controls.letPhonesAnswer}>
              <Icon name="phone" />
              {t('quiz.letPhones')}
            </button>
          )}
          {open ? (
            <button className="bx-btn bx-btn--text" onClick={controls.close}>
              <Icon name="pause" />
              {t('quiz.close')}
            </button>
          ) : (
            <button className="bx-btn bx-btn--text" onClick={controls.finish}>
              <Icon name="close" />
              {t('quiz.done')}
            </button>
          )}
        </div>
      </div>
    </Widget>
  );
}
