import { useId, useMemo, useState } from 'react';
import { getLanguage, tp, useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { QrCode } from '../../ui/LiveBoard';
import type { ActivityRecord } from '../quiz/model';
import { dayKey, savedDay } from '../attendance/attendance';
import {
  MAX_QR_LINK,
  boardTopics,
  quizScore,
  recapMessage,
  replayLinkFor,
  saveClassName,
  savedClassName,
  whatsAppLink,
} from './recap';

/**
 * One message for the class's parent group: what was taught, homework, the lesson recording, and
 * how the class did. Only class-level facts: no single child's name or marks.
 */
export function RecapDialog({
  pages,
  records,
  onClose,
  onCopied,
  today = new Date(),
}: {
  /** Each page's text, in page order */
  pages: readonly (readonly string[])[];
  /** Quiz history, any order */
  records: readonly ActivityRecord[];
  onClose: () => void;
  onCopied: () => void;
  today?: Date;
}) {
  const t = useT();
  const ids = useId();
  const date = dayKey(today);
  const [className, setClassName] = useState(savedClassName);
  const [topics, setTopics] = useState(() => boardTopics(pages).join('\n'));
  const [homework, setHomework] = useState('');
  const [replay, setReplay] = useState(() => replayLinkFor(date));
  const attendance = useMemo(() => savedDay(date), [date]);
  const quiz = useMemo(() => {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return quizScore(records, start, start + 24 * 60 * 60 * 1000);
  }, [records, today]);
  const [withAttendance, setWithAttendance] = useState(true);
  const [withQuiz, setWithQuiz] = useState(true);
  const [qr, setQr] = useState(false);

  const longDate = today.toLocaleDateString(getLanguage(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const message = recapMessage(
    {
      className,
      date: longDate,
      topics: topics.split('\n'),
      homework,
      replayLink: /^https?:\/\/\S+$/.test(replay.trim()) ? replay.trim() : undefined,
      attendance:
        withAttendance && attendance
          ? { present: attendance.present.length, total: attendance.total }
          : undefined,
      quiz: withQuiz && quiz ? quiz : undefined,
    },
    {
      heading: (name, d) =>
        name
          ? t('recap.heading', { className: name, date: d })
          : t('recap.headingNoClass', { date: d }),
      topics: t('recap.topics'),
      homework: t('recap.homework'),
      replay: t('recap.replay'),
      attendance: (present, total) => t('recap.attendance', { present, total }),
      quiz: (percent, questions) => tp('recap.quiz', questions, { percent }),
    },
  );
  const hasContent = topics.trim() !== '' || homework.trim() !== '';
  const link = whatsAppLink(message);

  const copy = async () => {
    saveClassName(className);
    try {
      await navigator.clipboard.writeText(message);
      onCopied();
    } catch {
      // The message is on screen to select by hand.
    }
  };
  const share = async () => {
    saveClassName(className);
    try {
      await navigator.share({ text: message });
    } catch {
      // Cancelled, or not allowed: the other buttons still work.
    }
  };

  return (
    <Dialog title={t('tool.recap')} testId="recap" onClose={onClose}>
      <div className="bx-recap">
        <p className="bx-share__help">{t('recap.help')}</p>
        <label className="bx-field">
          <span>{t('recap.className')}</span>
          <input
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            placeholder={t('recap.classPlaceholder')}
            data-testid="recap-class"
          />
        </label>
        <label className="bx-field">
          <span>{t('recap.topicsLabel')}</span>
          <textarea
            rows={4}
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
            data-testid="recap-topics"
          />
        </label>
        <label className="bx-field">
          <span>{t('recap.homeworkLabel')}</span>
          <textarea
            rows={2}
            value={homework}
            onChange={(e) => setHomework(e.target.value)}
            data-testid="recap-homework"
          />
        </label>
        <label className="bx-field">
          <span>{t('recap.replayLabel')}</span>
          <input
            type="url"
            value={replay}
            onChange={(e) => setReplay(e.target.value)}
            data-testid="recap-replay"
          />
        </label>
        {attendance && (
          <label className="bx-recap__check">
            <input
              type="checkbox"
              checked={withAttendance}
              onChange={(e) => setWithAttendance(e.target.checked)}
              data-testid="recap-with-attendance"
            />
            {t('recap.includeAttendance')}
          </label>
        )}
        {quiz && (
          <label className="bx-recap__check">
            <input
              type="checkbox"
              checked={withQuiz}
              onChange={(e) => setWithQuiz(e.target.checked)}
              data-testid="recap-with-quiz"
            />
            {t('recap.includeQuiz')}
          </label>
        )}
        <h3 className="bx-recap__title" id={`${ids}-preview`}>
          {t('recap.preview')}
        </h3>
        <pre
          className="bx-recap__preview"
          aria-labelledby={`${ids}-preview`}
          tabIndex={0}
          data-testid="recap-message"
        >
          {hasContent ? message : t('recap.empty')}
        </pre>
        {hasContent && (
          <div className="bx-share__actions">
            {typeof navigator.share === 'function' && (
              <button className="bx-btn bx-btn--primary" onClick={() => void share()}>
                <Icon name="share" />
                {t('recap.share')}
              </button>
            )}
            <a
              className="bx-btn"
              href={link}
              target="_blank"
              rel="noreferrer"
              onClick={() => saveClassName(className)}
              data-testid="recap-whatsapp"
            >
              <Icon name="send" />
              {t('recap.whatsapp')}
            </a>
            <button className="bx-btn" onClick={() => void copy()} data-testid="recap-copy">
              <Icon name="copy" />
              {t('recap.copy')}
            </button>
            <button
              className="bx-btn bx-btn--text"
              onClick={() => setQr((v) => !v)}
              aria-expanded={qr}
              data-testid="recap-qr-toggle"
            >
              <Icon name="qr" />
              {t('recap.qrButton')}
            </button>
          </div>
        )}
        {hasContent &&
          qr &&
          (link.length <= MAX_QR_LINK ? (
            <div className="bx-recap__qr">
              <QrCode text={link} label={t('recap.qr')} />
              <p className="bx-share__help">{t('recap.qr')}</p>
            </div>
          ) : (
            <p className="bx-share__help" role="status" data-testid="recap-qr-long">
              {t('recap.qrTooLong')}
            </p>
          ))}
      </div>
    </Dialog>
  );
}
