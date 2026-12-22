import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Timeline } from './timeline';

/** A recorded lesson: the board timeline and, if the microphone was on, the voice. */
export interface Lesson {
  id: string;
  title: string;
  /** ms since epoch */
  createdAt: number;
  /** ms */
  duration: number;
  timeline: Timeline;
  audio?: Blob;
  /** What was said, phrase by phrase, turned into text on this device while recording */
  transcript?: SpokenLine[];
  /** What was written on each page, read after the lesson; missing until it has been read */
  written?: WrittenText[];
}

export interface SpokenLine {
  /** ms from the start of the lesson */
  t: number;
  text: string;
}

export interface WrittenText {
  /** ms: the moment the page was finished */
  t: number;
  /** 1-based, in the order the pages were shown */
  page: number;
  text: string;
}

export const LESSON_FORMAT = 'boardx-lesson';
export const LESSON_EXTENSION = '.boardx-lesson';

interface LessonManifest {
  format: typeof LESSON_FORMAT;
  version: 1;
  id: string;
  title: string;
  createdAt: number;
  duration: number;
  audio?: { file: string; type: string };
  timeline: Timeline;
  transcript?: SpokenLine[];
  written?: WrittenText[];
}

let counter = 0;
export function newLessonId(): string {
  counter += 1;
  return `L${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function audioExtension(type: string): string {
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mp4') || type.includes('aac')) return 'm4a';
  if (type.includes('wav')) return 'wav';
  return 'webm';
}

/** One file holding the whole lesson (a zip: lesson.json + the voice), to download or share. */
export async function packLesson(lesson: Lesson): Promise<Uint8Array> {
  const manifest: LessonManifest = {
    format: LESSON_FORMAT,
    version: 1,
    id: lesson.id,
    title: lesson.title,
    createdAt: lesson.createdAt,
    duration: lesson.duration,
    timeline: lesson.timeline,
    transcript: lesson.transcript,
    written: lesson.written,
  };
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
  if (lesson.audio) {
    const type = lesson.audio.type || 'audio/webm';
    const file = `audio.${audioExtension(type)}`;
    manifest.audio = { file, type };
    // Audio is already compressed: store it as is
    files[file] = [new Uint8Array(await lesson.audio.arrayBuffer()), { level: 0 }];
  }
  files['lesson.json'] = strToU8(JSON.stringify(manifest));
  return zipSync(files, { level: 6 });
}

/** Read a lesson file. Throws if it isn't one. */
export function unpackLesson(data: Uint8Array): Lesson {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error('not a lesson file');
  }
  const raw = files['lesson.json'];
  if (!raw) throw new Error('not a lesson file');
  const m = JSON.parse(strFromU8(raw)) as LessonManifest;
  if (m.format !== LESSON_FORMAT || !m.timeline || !Array.isArray(m.timeline.events)) {
    throw new Error('not a lesson file');
  }
  const audioBytes = m.audio && files[m.audio.file];
  return {
    id: m.id || newLessonId(),
    title: m.title ?? '',
    createdAt: m.createdAt ?? Date.now(),
    duration: m.duration ?? m.timeline.duration,
    timeline: m.timeline,
    audio: audioBytes ? new Blob([audioBytes as BlobPart], { type: m.audio!.type }) : undefined,
    transcript: Array.isArray(m.transcript) ? m.transcript : undefined,
    written: Array.isArray(m.written) ? m.written : undefined,
  };
}

/** "m:ss" or "h:mm:ss" */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
