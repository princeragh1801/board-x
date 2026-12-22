import { useEffect, useRef, useState } from 'react';
import { getLanguage, useT } from '../i18n';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { downloadBlob } from '../tools/export/download';
import { formatDuration, LESSON_EXTENSION, packLesson, unpackLesson, type Lesson } from './lesson';
import type { LessonStore } from './LessonStore';

function useLessons(store: LessonStore): Lesson[] | null {
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void store.list().then((l) => live && setLessons(l));
    load();
    const unsub = store.subscribe(load);
    return () => {
      live = false;
      unsub();
    };
  }, [store]);
  return lessons;
}

export async function downloadLessonFile(lesson: Lesson): Promise<void> {
  const data = await packLesson(lesson);
  const name = lesson.title.replace(/[\\/:*?"<>|]/g, '-');
  downloadBlob(
    new Blob([data as BlobPart], { type: 'application/zip' }),
    `${name}${LESSON_EXTENSION}`,
  );
}

/** Recorded lessons on this device: play, share, download or delete them. */
export function LessonsDialog({
  store,
  recording,
  onRecord,
  onPlay,
  onShare,
  onSearch,
  onClose,
}: {
  store: LessonStore;
  recording: boolean;
  onRecord: () => void;
  onPlay: (lesson: Lesson) => void;
  onShare: (lesson: Lesson) => void;
  onSearch?: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const lessons = useLessons(store);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      onPlay(unpackLesson(new Uint8Array(await file.arrayBuffer())));
    } catch {
      setBad(true);
    }
  };

  const date = (ms: number) =>
    new Date(ms).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Dialog title={t('replay.lessons')} testId="lessons" onClose={onClose}>
      <div className="bx-share__actions">
        {!recording && (
          <button className="bx-btn bx-btn--primary" onClick={onRecord} data-testid="lesson-record">
            <span className="bx-rec-dot" aria-hidden="true" />
            {t('replay.start')}
          </button>
        )}
        <button className="bx-btn bx-btn--text" onClick={() => fileRef.current?.click()}>
          <Icon name="folder" />
          {t('replay.openFile')}
        </button>
        {onSearch && (
          <button className="bx-btn bx-btn--text" onClick={onSearch} data-testid="lesson-search">
            <Icon name="search" />
            {t('tool.search')}
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept={LESSON_EXTENSION}
          hidden
          data-testid="lesson-file-input"
          onChange={(e) => {
            void open(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {bad && (
        <p className="bx-share__help" role="alert">
          {t('replay.badFile')}
        </p>
      )}
      {lessons && !lessons.length && <p className="bx-share__help">{t('replay.empty')}</p>}
      <ul className="bx-lessons">
        {lessons?.map((l) => (
          <li key={l.id} className="bx-lessons__item" data-testid="lesson-item">
            <div className="bx-lessons__info">
              <strong>{l.title}</strong>
              <span>
                {`${date(l.createdAt)} · ${formatDuration(l.duration)}`}
                {!l.audio && ` · ${t('replay.noVoice')}`}
              </span>
            </div>
            <div className="bx-lessons__actions">
              <button
                className="bx-btn"
                onClick={() => onPlay(l)}
                aria-label={t('replay.playLesson', { title: l.title })}
              >
                <Icon name="play" />
              </button>
              <button
                className="bx-btn"
                onClick={() => onShare(l)}
                aria-label={t('replay.shareLesson', { title: l.title })}
              >
                <Icon name="qr" />
              </button>
              <button
                className="bx-btn"
                onClick={() => void downloadLessonFile(l)}
                aria-label={t('replay.download', { title: l.title })}
              >
                <Icon name="save" />
              </button>
              <button
                className={`bx-btn${confirm === l.id ? ' bx-btn--danger' : ''}`}
                onClick={() => {
                  if (confirm === l.id) void store.delete(l.id);
                  else setConfirm(l.id);
                }}
                aria-label={t(confirm === l.id ? 'replay.confirmDelete' : 'replay.delete', {
                  title: l.title,
                })}
              >
                <Icon name="trash" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
