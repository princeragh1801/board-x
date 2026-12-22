import { useEffect, useMemo, useState } from 'react';
import { tp, useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import { formatDuration, type Lesson } from '../../replay/lesson';
import type { LessonStore } from '../../replay/LessonStore';
import { findPhrase, snippet, type Snippet } from './match';
import {
  indexLessons,
  readBoardPages,
  type BoardPage,
  type BoardPageText,
  type InkReader,
} from './indexer';

export type SearchHit =
  | { source: 'board'; page: number; score: number; snip: Snippet }
  | {
      source: 'lesson';
      kind: 'spoken' | 'written';
      lesson: Lesson;
      t: number;
      page?: number;
      score: number;
      snip: Snippet;
    };

const MAX_HITS = 30;

/** Every place the phrase was written on the board or said or written in a lesson, best first. */
export function searchAll(
  query: string,
  board: readonly BoardPageText[],
  lessons: readonly Lesson[],
): SearchHit[] {
  const hits: SearchHit[] = [];
  for (const p of board) {
    const m = findPhrase(query, p.text);
    if (m) hits.push({ source: 'board', page: p.page, score: m.score, snip: snippet(p.text, m) });
  }
  for (const lesson of lessons) {
    for (const line of lesson.transcript ?? []) {
      const m = findPhrase(query, line.text);
      if (m) {
        hits.push({
          source: 'lesson',
          kind: 'spoken',
          lesson,
          t: line.t,
          score: m.score,
          snip: snippet(line.text, m),
        });
      }
    }
    for (const w of lesson.written ?? []) {
      const m = findPhrase(query, w.text);
      if (m) {
        hits.push({
          source: 'lesson',
          kind: 'written',
          lesson,
          t: w.t,
          page: w.page,
          score: m.score,
          snip: snippet(w.text, m),
        });
      }
    }
  }
  // Stable sort: exact matches first, otherwise board, then lessons newest first, in time order
  return hits.sort((a, b) => b.score - a.score).slice(0, MAX_HITS);
}

function useLessonList(store: LessonStore): Lesson[] {
  const [lessons, setLessons] = useState<Lesson[]>([]);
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

/**
 * Search this board and the recorded lessons for something that was written or said. Writing
 * not read yet is read first, on this device (shown while it happens); results come in as it does.
 */
export function SearchDialog({
  lessonStore,
  boardPages,
  reader,
  onOpenPage,
  onPlay,
  onClose,
}: {
  lessonStore: LessonStore;
  /** The board's pages now (null when no board is open) */
  boardPages: () => BoardPage[] | null;
  reader: InkReader;
  /** 1-based page of this board */
  onOpenPage: (page: number) => void;
  onPlay: (lesson: Lesson, at: number) => void;
  onClose: () => void;
}) {
  const t = useT();
  const lessons = useLessonList(lessonStore);
  const [query, setQuery] = useState('');
  const [board, setBoard] = useState<BoardPageText[]>([]);
  const [boardLeft, setBoardLeft] = useState(0);
  const [lessonsLeft, setLessonsLeft] = useState(0);
  const [boardDone, setBoardDone] = useState(false);
  const [lessonsDone, setLessonsDone] = useState(false);

  useEffect(() => {
    let live = true;
    const pages = boardPages();
    const lessonsRead = () =>
      indexLessons(lessonStore, reader, (n) => live && setLessonsLeft(n))
        .catch(() => undefined)
        .finally(() => live && setLessonsDone(true));
    // The board first: it is what the teacher most likely looks for
    const boardRead = pages
      ? readBoardPages(pages, reader, (n) => live && setBoardLeft(n)).then(
          (b) => live && setBoard(b),
        )
      : Promise.resolve();
    void boardRead
      .catch(() => undefined)
      .finally(() => {
        if (!live) return;
        setBoardDone(true);
        void lessonsRead();
      });
    return () => {
      live = false;
    };
  }, [boardPages, lessonStore, reader]);

  const hits = useMemo(() => searchAll(query, board, lessons), [query, board, lessons]);
  const reading = !boardDone || !lessonsDone;
  const left = boardLeft + lessonsLeft;

  const label = (h: SearchHit) =>
    h.source === 'board'
      ? t('search.onBoard', { page: h.page })
      : h.kind === 'spoken'
        ? t('search.said', { time: formatDuration(h.t), title: h.lesson.title })
        : t('search.written', { page: h.page ?? 1, title: h.lesson.title });

  return (
    <Dialog title={t('search.title')} testId="search" onClose={onClose}>
      <label className="bx-more__search">
        <Icon name="search" />
        <span className="bx-sr-only">{t('search.label')}</span>
        <input
          type="search"
          value={query}
          placeholder={t('search.placeholder')}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          data-testid="search-input"
        />
      </label>
      <p
        className="bx-share__help"
        role="status"
        data-testid="search-status"
        data-status={reading ? 'reading' : 'ready'}
      >
        {reading
          ? left
            ? tp('search.reading', left, { n: left })
            : t('search.preparing')
          : t('search.ready')}
      </p>
      {!query.trim() ? (
        <p className="bx-share__help">{t('search.hint')}</p>
      ) : !hits.length ? (
        <p className="bx-share__help" data-testid="search-none">
          {t('search.none', { q: query.trim() })}
        </p>
      ) : (
        <ul className="bx-lessons" aria-label={t('search.results')}>
          {hits.map((h, i) => (
            <li key={i}>
              <button
                className="bx-search-hit"
                data-testid="search-result"
                data-source={h.source}
                data-kind={h.source === 'board' ? 'written' : h.kind}
                onClick={() => (h.source === 'board' ? onOpenPage(h.page) : onPlay(h.lesson, h.t))}
              >
                <Icon name={h.source === 'board' ? 'pen' : h.kind === 'spoken' ? 'mic' : 'play'} />
                <span className="bx-search-hit__text">
                  <strong>{label(h)}</strong>
                  <span>
                    {h.snip.before} <mark>{h.snip.match}</mark> {h.snip.after}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
