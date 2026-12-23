import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { QrCode } from '../ui/LiveBoard';
import { defaultSyncServer } from '../sync/room';
import { packLesson, type Lesson } from './lesson';
import { lessonLink, uploadLesson } from './share';
import { downloadLessonFile } from './LessonsDialog';
import { dayKey } from '../tools/attendance/attendance';
import { rememberReplayLink } from '../tools/recap/recap';

type State = { kind: 'uploading' } | { kind: 'done'; link: string } | { kind: 'failed' };

/** Upload a lesson so students and parents can watch it from a link or QR code. */
export function ShareLessonDialog({
  lesson,
  onClose,
  onCopied,
  server = defaultSyncServer(),
}: {
  lesson: Lesson;
  onClose: () => void;
  onCopied: () => void;
  server?: string;
}) {
  const t = useT();
  const [state, setState] = useState<State>({ kind: 'uploading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ kind: 'uploading' });
    packLesson(lesson)
      .then((data) => uploadLesson(data, server))
      .then(
        (id) => {
          const link = lessonLink(id, server);
          // The parent recap offers today's recording
          rememberReplayLink(link, dayKey(new Date()));
          if (live) setState({ kind: 'done', link });
        },
        () => live && setState({ kind: 'failed' }),
      );
    return () => {
      live = false;
    };
  }, [lesson, server, attempt]);

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      onCopied();
    } catch {
      // The link is on screen to copy by hand.
    }
  };

  return (
    <Dialog title={t('replay.shareTitle')} testId="share-lesson" onClose={onClose}>
      {state.kind === 'uploading' && (
        <p className="bx-share__help" role="status">
          {t('replay.uploading')}
        </p>
      )}
      {state.kind === 'failed' && (
        <>
          <p className="bx-share__help" role="alert">
            {t('replay.uploadFailed')}
          </p>
          <div className="bx-share__actions">
            <button className="bx-btn bx-btn--text" onClick={() => setAttempt((n) => n + 1)}>
              <Icon name="restore" />
              {t('replay.retry')}
            </button>
            <button className="bx-btn bx-btn--text" onClick={() => void downloadLessonFile(lesson)}>
              <Icon name="save" />
              {t('replay.downloadFile')}
            </button>
          </div>
        </>
      )}
      {state.kind === 'done' && (
        <div className="bx-share">
          <QrCode text={state.link} label={t('replay.qr')} />
          <div className="bx-share__info">
            <p className="bx-share__help">{t('replay.shareHelp')}</p>
            <p className="bx-share__link" data-testid="lesson-link">
              {state.link}
            </p>
            <div className="bx-share__actions">
              <button className="bx-btn bx-btn--text" onClick={() => void copy(state.link)}>
                <Icon name="copy" />
                {t('sync.copyLink')}
              </button>
              <a
                className="bx-btn bx-btn--text"
                href={`https://wa.me/?text=${encodeURIComponent(`${lesson.title} ${state.link}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="phone" />
                {t('replay.whatsapp')}
              </a>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
