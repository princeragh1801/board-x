import { useState } from 'react';
import { getLanguage, useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { downloadBlob } from '../export/download';
import {
  OPTION_LETTERS,
  hasChoices,
  isCorrect,
  reportCsv,
  tally,
  validAnswer,
  type ActivityRecord,
  type Answer,
} from './model';
import { KIND_LABELS } from './labels';
import type { QuizHistory } from './QuizHistory';
import { useChanges } from './hooks';

function answerText(r: ActivityRecord, ans: Answer, t: ReturnType<typeof useT>): string {
  const a = r.activity;
  if (a.kind === 'tf') return ans.choice === 0 ? t('quiz.true') : t('quiz.false');
  if (hasChoices(a.kind)) return `${OPTION_LETTERS[ans.choice!]}. ${a.options[ans.choice!]}`;
  if (a.kind === 'exit') return `${ans.rating}/5 ${ans.text ?? ''}`.trim();
  return ans.text ?? '';
}

/** Past questions with each student's answer; download as a spreadsheet (CSV). */
export function ReportsDialog({ history, onClose }: { history: QuizHistory; onClose: () => void }) {
  const t = useT();
  useChanges(history);
  const records = history.list();
  const [confirmClear, setConfirmClear] = useState(false);
  const when = new Intl.DateTimeFormat(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' });

  const download = () => {
    const csv = reportCsv(records.slice().reverse(), {
      header: [
        t('quiz.csv.date'),
        t('quiz.question'),
        t('quiz.kind'),
        t('quiz.csv.student'),
        t('quiz.csv.answer'),
        t('quiz.csv.correct'),
      ],
      kinds: {
        mcq: t('quiz.kind.mcq'),
        tf: t('quiz.kind.tf'),
        fill: t('quiz.kind.fill'),
        poll: t('quiz.kind.poll'),
        exit: t('quiz.kind.exit'),
      },
      yes: t('quiz.csv.yes'),
      no: t('quiz.csv.no'),
      trueLabel: t('quiz.true'),
      falseLabel: t('quiz.false'),
    });
    const date = new Date().toISOString().slice(0, 10);
    // A byte-order mark so spreadsheet apps read Indian scripts correctly.
    downloadBlob(
      new Blob(['\ufeff', csv], { type: 'text/csv' }),
      `${t('quiz.csv.file')} ${date}.csv`,
    );
  };

  return (
    <Dialog title={t('quiz.reports')} testId="quiz-reports" onClose={onClose}>
      {records.length === 0 ? (
        <p className="bx-share__help">{t('quiz.reports.empty')}</p>
      ) : (
        <ul className="bx-reports">
          {records.map((r) => {
            const answers = Object.values(r.answers).filter((ans) => validAnswer(r.activity, ans));
            const results = tally(r.activity, r.key, answers);
            const pct =
              results.correct !== null && results.answered
                ? Math.round((results.correct / results.answered) * 100)
                : null;
            return (
              <li key={r.activity.id}>
                <details className="bx-report" data-testid="report">
                  <summary>
                    <span className="bx-report__q">{r.activity.question}</span>
                    <span className="bx-report__meta">
                      {t(KIND_LABELS[r.activity.kind])} · {when.format(r.activity.startedAt)} ·{' '}
                      {t('quiz.reports.answers', { n: results.answered })}
                      {pct !== null && ` · ${t('quiz.reports.correct', { pct })}`}
                    </span>
                  </summary>
                  <table className="bx-report__table">
                    <thead>
                      <tr>
                        <th scope="col">{t('quiz.csv.student')}</th>
                        <th scope="col">{t('quiz.csv.answer')}</th>
                        <th scope="col">{t('quiz.csv.correct')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {answers
                        .slice()
                        .sort((x, y) => x.name.localeCompare(y.name))
                        .map((ans, i) => {
                          const right = isCorrect(r.activity.kind, r.key, ans);
                          return (
                            <tr key={i}>
                              <td>{ans.name}</td>
                              <td>{answerText(r, ans, t)}</td>
                              <td>
                                {right === null ? '' : right ? t('quiz.csv.yes') : t('quiz.csv.no')}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      <div className="bx-share__actions">
        <button className="bx-btn bx-btn--primary" onClick={download} disabled={!records.length}>
          <Icon name="save" />
          {t('quiz.reports.download')}
        </button>
        {records.length > 0 && (
          <button
            className="bx-btn bx-btn--text bx-btn--danger"
            onClick={() => {
              if (confirmClear) {
                history.clear();
                setConfirmClear(false);
              } else setConfirmClear(true);
            }}
          >
            <Icon name="trash" />
            {t(confirmClear ? 'quiz.reports.confirmClear' : 'quiz.reports.clear')}
          </button>
        )}
      </div>
    </Dialog>
  );
}
