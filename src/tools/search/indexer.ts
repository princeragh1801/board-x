import type { BoardScene, InkStroke, SceneElement } from '../../canvas/types';
import { inkOf, textOf } from '../../canvas/sceneContent';
import type { Lesson, WrittenText } from '../../replay/lesson';
import type { LessonStore } from '../../replay/LessonStore';
import type { Timeline } from '../../replay/timeline';
import {
  canReadHandwriting,
  defaultHandwritingLang,
  readHandwriting,
  renderInk,
  type HandwritingLang,
} from '../recognize/handwriting';

/**
 * Turns pages into searchable text: typed text as it is, handwriting read on this device (T32).
 */

/** Reads the handwriting on several pages at once (one text per page) */
export type InkReader = (pages: readonly (readonly InkStroke[])[]) => Promise<string[]>;

/** Reads with Tesseract on this device; in English, and also in Hindi for Hindi and Marathi. */
export function deviceInkReader(uiLanguage: string): InkReader {
  if (!canReadHandwriting()) return async (pages) => pages.map(() => '');
  const langs: HandwritingLang[] =
    defaultHandwritingLang(uiLanguage) === 'hin' ? ['hin', 'eng'] : ['eng'];
  return async (pages) => {
    const canvases = pages.map((strokes) => (strokes.length ? renderInk(strokes) : null));
    const out = pages.map(() => [] as string[]);
    // Language by language: switching the reader's language reloads it
    for (const lang of langs) {
      for (let i = 0; i < canvases.length; i++) {
        const c = canvases[i];
        if (!c) continue;
        const { text } = await readHandwriting(c, lang);
        if (text) out[i].push(text);
      }
    }
    return out.map((parts) => parts.join('\n'));
  };
}

export interface LessonPage {
  /** 0-based, in the order the pages were first shown */
  index: number;
  elements: SceneElement[];
  /** ms: the last change on the page */
  lastChange: number;
}

/** Each page of a lesson as it was at the end. */
export function lessonPages(timeline: Timeline): LessonPage[] {
  const pages = new Map<string, { index: number; els: Map<string, SceneElement>; last: number }>();
  let cur: { index: number; els: Map<string, SceneElement>; last: number } | null = null;
  for (const ev of timeline.events) {
    if (ev.page) {
      cur = pages.get(ev.page) ?? null;
      if (!cur) {
        cur = { index: pages.size, els: new Map(), last: ev.t };
        pages.set(ev.page, cur);
      }
      if (ev.key) cur.els = new Map(ev.key.map((e) => [e.id, e]));
    }
    if (!cur) continue;
    let changed = false;
    for (const e of ev.set ?? []) {
      // Strokes still being drawn refer to their finished copy, which comes later
      if (!('id' in e)) continue;
      cur.els.set(e.id, e);
      changed = true;
    }
    for (const id of ev.del ?? []) changed = cur.els.delete(id) || changed;
    if (changed) cur.last = ev.t;
  }
  return [...pages.values()].map((p) => ({
    index: p.index,
    elements: [...p.els.values()],
    lastChange: p.last,
  }));
}

/** Typed text first, then the handwriting */
function pageTexts(scenes: readonly (readonly SceneElement[])[], read: string[]): string[] {
  return scenes.map((els, i) => [...textOf(els), read[i] ?? ''].join('\n').trim());
}

/** What was written in a lesson, page by page. */
export async function readLessonWriting(
  timeline: Timeline,
  read: InkReader,
): Promise<WrittenText[]> {
  const pages = lessonPages(timeline);
  const els = pages.map((p) => p.elements);
  const texts = pageTexts(els, await read(els.map(inkOf)));
  return pages
    .map((p, i) => ({ t: p.lastChange, page: p.index + 1, text: texts[i] }))
    .filter((w) => w.text);
}

/** Read the writing of saved lessons that haven't been read yet; one at a time, newest first. */
export async function indexLessons(
  store: LessonStore,
  read: InkReader,
  onProgress?: (left: number) => void,
): Promise<void> {
  const todo = (await store.list()).filter((l) => !l.written);
  for (let i = 0; i < todo.length; i++) {
    onProgress?.(todo.length - i);
    await indexLesson(store, todo[i].id, read);
  }
  onProgress?.(0);
}

/** Read one lesson's writing and keep it with the lesson. */
export async function indexLesson(store: LessonStore, id: string, read: InkReader): Promise<void> {
  const lesson: Lesson | undefined = await store.get(id);
  if (!lesson || lesson.written) return;
  const written = await readLessonWriting(lesson.timeline, read);
  // It may have been deleted while it was being read
  const now = await store.get(id);
  if (now) await store.save({ ...now, written });
}

export interface BoardPage {
  id: string;
  /** Changes whenever the page does */
  version: string;
  scene: BoardScene;
}

export interface BoardPageText {
  /** 1-based */
  page: number;
  text: string;
}

const CACHE_KEY = 'boardx.search.board';
type Cache = Record<string, { v: string; text: string }>;

function loadCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Cache;
  } catch {
    return {};
  }
}

/**
 * The text of each page of the board. Pages read before and unchanged since are not read again
 * (kept on this device).
 */
export async function readBoardPages(
  pages: readonly BoardPage[],
  read: InkReader,
  onProgress?: (left: number) => void,
): Promise<BoardPageText[]> {
  const cache = loadCache();
  const todo = pages.filter((p) => cache[p.id]?.v !== p.version);
  onProgress?.(todo.length);
  if (todo.length) {
    const els = todo.map((p) => p.scene.elements);
    const texts = pageTexts(els, await read(els.map(inkOf)));
    todo.forEach((p, i) => (cache[p.id] = { v: p.version, text: texts[i] }));
    const keep: Cache = {};
    for (const p of pages) keep[p.id] = cache[p.id];
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(keep));
    } catch {
      // Read again next time
    }
  }
  onProgress?.(0);
  return pages.map((p, i) => ({ page: i + 1, text: cache[p.id]?.text ?? '' }));
}
