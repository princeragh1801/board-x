import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InkStroke, SceneElement } from '../../canvas/types';
import { inkOf, textOf } from '../../canvas/sceneContent';
import { LessonStore } from '../../replay/LessonStore';
import { packLesson, unpackLesson, type Lesson } from '../../replay/lesson';
import type { Timeline } from '../../replay/timeline';
import { setVoiceCommandsListening, shareHeard } from '../voice/speechTap';
import {
  indexLesson,
  indexLessons,
  lessonPages,
  readBoardPages,
  readLessonWriting,
  type BoardPage,
  type InkReader,
} from './indexer';
import { findPhrase, snippet, words } from './match';
import { SearchDialog, searchAll } from './SearchDialog';
import { LessonTranscriber, PHRASE_LEAD_MS, transcriptLang } from './transcriber';

const stroke = (id: string, x: number, extra: Partial<SceneElement> = {}): SceneElement => ({
  id,
  type: 'freedraw',
  x,
  y: 10,
  points: [
    [0, 0],
    [5, 5],
  ],
  strokeColor: '#1e1e1e',
  strokeWidth: 2,
  version: 1,
  ...extra,
});
const text = (id: string, value: string, extra: Partial<SceneElement> = {}): SceneElement => ({
  id,
  type: 'text',
  text: value,
  version: 1,
  ...extra,
});

/** Reads each page as the ids of its strokes, so tests can see what was read */
const fakeReader = (): InkReader & { calls: number } => {
  const read = (async (pages: readonly (readonly InkStroke[])[]) => {
    read.calls += 1;
    return pages.map((p) => p.map((s) => `ink-${s.id}`).join(' '));
  }) as InkReader & { calls: number };
  read.calls = 0;
  return read;
};

describe('finding a phrase', () => {
  it('splits text into lower-case words, keeping Indian vowel signs', () => {
    expect(words('Plants need SUNLIGHT, water.')).toEqual(['plants', 'need', 'sunlight', 'water']);
    expect(words('प्रकाश संश्लेषण!')).toEqual(['प्रकाश', 'संश्लेषण']);
  });

  it('finds exact phrases, the last word as it is being typed', () => {
    expect(findPhrase('need sun', 'Plants need sunlight')).toEqual({ score: 2, start: 1, end: 3 });
    expect(findPhrase('sunlight', 'Plants need sunlight')).toMatchObject({ score: 2 });
    expect(findPhrase('need water', 'Plants need sunlight')).toBeNull();
    expect(findPhrase('  ', 'anything')).toBeNull();
  });

  it('forgives small reading mistakes in longer words only', () => {
    expect(findPhrase('photosynthesis', 'the photosynthesls cycle')).toMatchObject({ score: 1 });
    expect(findPhrase('chlorophyll', 'chiorophyil')).toMatchObject({ score: 1 });
    expect(findPhrase('chlorophyll', 'chiorophyii')).toBeNull();
    expect(findPhrase('cat', 'the cut')).toBeNull();
    expect(findPhrase('संश्लेषण', 'प्रकाश संश्लेशण')).toMatchObject({ score: 1 });
  });

  it('shows the words around the match', () => {
    const t = 'one two three four five six seven eight nine ten eleven twelve';
    const s = snippet(t, findPhrase('seven', t)!, 2);
    expect(s).toEqual({ before: '… five six', match: 'seven', after: 'eight nine …' });
  });
});

describe('page content', () => {
  it('reads strokes and text, leaving out deleted ones', () => {
    const els = [stroke('a', 100), stroke('b', 0, { isDeleted: true }), text('t', ' Hello ')];
    expect(inkOf(els)).toEqual([
      {
        id: 'a',
        points: [
          { x: 100, y: 10 },
          { x: 105, y: 15 },
        ],
        color: '#1e1e1e',
        width: 2,
      },
    ]);
    expect(textOf([...els, text('gone', 'x', { isDeleted: true })])).toEqual(['Hello']);
  });

  it('rebuilds each page of a lesson as it was at the end', () => {
    const timeline: Timeline = {
      version: 1,
      duration: 9000,
      files: {},
      events: [
        { t: 0, page: 'p1', key: [text('old', 'Already there')] },
        { t: 500, set: [{ ref: 's1', n: 1 }] },
        { t: 1000, set: [stroke('s1', 0)] },
        { t: 2000, page: 'p2', key: [] },
        { t: 3000, set: [stroke('s2', 0), stroke('s3', 50)] },
        { t: 4000, del: ['s3'] },
        { t: 5000, page: 'p1', key: [text('old', 'Already there'), stroke('s1', 0)] },
        { t: 6000, del: ['missing'] },
      ],
    };
    const pages = lessonPages(timeline);
    expect(pages.map((p) => [p.index, p.elements.map((e) => e.id), p.lastChange])).toEqual([
      [0, ['old', 's1'], 1000],
      [1, ['s2'], 4000],
    ]);
  });
});

const lessonTimeline: Timeline = {
  version: 1,
  duration: 8000,
  files: {},
  events: [
    { t: 0, page: 'p1', key: [] },
    { t: 1200, set: [stroke('w1', 0), text('label', 'Water cycle')] },
    { t: 3000, page: 'p2', key: [] },
  ],
};
const lesson = (id: string, extra: Partial<Lesson> = {}): Lesson => ({
  id,
  title: `Lesson ${id}`,
  createdAt: 1000,
  duration: 8000,
  timeline: lessonTimeline,
  ...extra,
});

describe('reading lessons and the board', () => {
  it('keeps what was written on each page, with the moment the page was finished', async () => {
    const read = fakeReader();
    expect(await readLessonWriting(lessonTimeline, read)).toEqual([
      { t: 1200, page: 1, text: 'Water cycle\nink-w1' },
    ]);
  });

  it('reads saved lessons once and keeps the text with them', async () => {
    const store = new LessonStore(`search-${Math.random()}`);
    await store.save(lesson('a'));
    await store.save(lesson('b', { createdAt: 2000, written: [] }));
    const read = fakeReader();
    const left: number[] = [];
    await indexLessons(store, read, (n) => left.push(n));
    expect(left).toEqual([1, 0]);
    expect((await store.get('a'))?.written).toEqual([
      { t: 1200, page: 1, text: 'Water cycle\nink-w1' },
    ]);
    expect((await store.get('b'))?.written).toEqual([]);
    await indexLessons(store, read);
    expect(read.calls).toBe(1);
  });

  it('does not bring back a lesson deleted while it was read', async () => {
    const store = new LessonStore(`search-${Math.random()}`);
    await store.save(lesson('a'));
    const slow: InkReader = async (pages) => {
      await store.delete('a');
      return pages.map(() => '');
    };
    await indexLesson(store, 'a', slow);
    expect(await store.list()).toEqual([]);
  });

  it('reads board pages again only when they change', async () => {
    localStorage.clear();
    const read = fakeReader();
    const pages: BoardPage[] = [
      { id: 'p1', version: '1', scene: { elements: [stroke('a', 0)], files: {} } },
      { id: 'p2', version: '1', scene: { elements: [text('t', 'Fractions')], files: {} } },
    ];
    expect(await readBoardPages(pages, read)).toEqual([
      { page: 1, text: 'ink-a' },
      { page: 2, text: 'Fractions' },
    ]);
    const left: number[] = [];
    pages[1] = { id: 'p2', version: '2', scene: { elements: [stroke('b', 0)], files: {} } };
    expect(await readBoardPages(pages, read, (n) => left.push(n))).toEqual([
      { page: 1, text: 'ink-a' },
      { page: 2, text: 'ink-b' },
    ]);
    expect(left).toEqual([1, 0]);
    expect(read.calls).toBe(2);
    await readBoardPages(pages, read);
    expect(read.calls).toBe(2);
  });

  it('keeps the transcript and writing in a lesson file', async () => {
    const l = lesson('f', {
      transcript: [{ t: 100, text: 'hello class' }],
      written: [{ t: 1200, page: 1, text: 'Water cycle' }],
    });
    const back = unpackLesson(await packLesson(l));
    expect(back.transcript).toEqual(l.transcript);
    expect(back.written).toEqual(l.written);
  });
});

describe('search results', () => {
  it('finds a phrase on the board, said in a lesson or written in a lesson', () => {
    const l = lesson('a', {
      transcript: [
        { t: 4000, text: 'today we learn about evaporation' },
        { t: 9000, text: 'clouds form when vapour cools' },
      ],
      written: [{ t: 1200, page: 2, text: 'Evaporation → clouds' }],
    });
    const hits = searchAll('evaporation', [{ page: 3, text: 'evaporation' }], [l]);
    expect(hits.map((h) => [h.source, h.source === 'lesson' ? [h.kind, h.t] : h.page])).toEqual([
      ['board', 3],
      ['lesson', ['spoken', 4000]],
      ['lesson', ['written', 1200]],
    ]);
    // Exact matches before near ones
    const near = searchAll('vapour', [{ page: 1, text: 'vapor' }], [l]);
    expect(near.map((h) => h.source)).toEqual(['lesson', 'board']);
    expect(searchAll('', [{ page: 1, text: 'x' }], [l])).toEqual([]);
  });
});

/** A stand-in for the browser's speech recognition */
class FakeRecognition {
  static instance: FakeRecognition | null = null;
  static available: ((o: unknown) => Promise<string>) | undefined = async () => 'available';
  lang = '';
  continuous = false;
  processLocally?: boolean;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  start() {
    FakeRecognition.instance = this;
  }
  stop() {}
  abort() {
    if (FakeRecognition.instance === this) FakeRecognition.instance = null;
  }
  say(text: string) {
    const result = Object.assign([{ transcript: text }], { isFinal: true });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
}

describe('lesson transcript', () => {
  beforeEach(() => {
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
    FakeRecognition.available = async () => 'available';
    FakeRecognition.instance = null;
    localStorage.clear();
  });
  afterEach(() => {
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    setVoiceCommandsListening(false);
  });

  it('picks the speech language for the UI language', () => {
    expect(transcriptLang('ta')).toBe('ta-IN');
    expect(transcriptLang('en')).toBe('en-IN');
    expect(transcriptLang('xx')).toBe('en-IN');
  });

  it('writes down what is said on the device, timed from the start', async () => {
    let now = 1000;
    const tr = new LessonTranscriber('en-IN', 'local', () => now);
    const rec = FakeRecognition.instance!;
    expect(rec).toMatchObject({ lang: 'en-IN', continuous: true, processLocally: true });
    expect(tr.listening).toBe(true);
    now = 1000 + PHRASE_LEAD_MS + 2000;
    rec.say('Plants need sunlight');
    now = 1000 + 500;
    rec.say('  ');
    rec.say('hello');
    expect(tr.stop()).toEqual([
      { t: 2000, text: 'Plants need sunlight' },
      { t: 0, text: 'hello' },
    ]);
    expect(FakeRecognition.instance).toBeNull();
  });

  it('shares the recogniser with voice commands', () => {
    const now = 0;
    const tr = new LessonTranscriber('en-IN', 'local', () => now);
    // Voice commands take over the microphone: the transcript gets what they hear
    setVoiceCommandsListening(true);
    expect(FakeRecognition.instance).toBeNull();
    shareHeard('next page');
    setVoiceCommandsListening(false);
    expect(FakeRecognition.instance).not.toBeNull();
    FakeRecognition.instance!.say('back to listening');
    expect(tr.stop().map((l) => l.text)).toEqual(['next page', 'back to listening']);
    shareHeard('after the end');
  });

  it('uses the online service only if the teacher agreed to it', async () => {
    FakeRecognition.available = undefined;
    const off = await LessonTranscriber.start('en');
    expect(FakeRecognition.instance).toBeNull();
    off.stop();
    localStorage.setItem('boardx.voice.online', '1');
    const on = await LessonTranscriber.start('hi');
    expect(FakeRecognition.instance).toMatchObject({ lang: 'hi-IN' });
    expect(FakeRecognition.instance!.processLocally).toBeUndefined();
    on.stop();
  });

  it('stops quietly if listening fails', () => {
    const tr = new LessonTranscriber('en-IN', 'local');
    FakeRecognition.instance!.onerror?.({ error: 'not-allowed' });
    expect(tr.listening).toBe(false);
    expect(tr.stop()).toEqual([]);
  });
});

describe('search dialog', () => {
  it('reads what is not read yet, then finds and opens results', async () => {
    localStorage.clear();
    const user = userEvent.setup();
    const store = new LessonStore(`search-${Math.random()}`);
    const said = lesson('a', { transcript: [{ t: 4000, text: 'Plants need sunlight' }] });
    await store.save(said);
    const onPlay = vi.fn();
    const onOpenPage = vi.fn();
    const pages = (): BoardPage[] => [
      { id: 'p1', version: '1', scene: { elements: [text('t', 'Sunlight and water')], files: {} } },
    ];
    render(
      <SearchDialog
        lessonStore={store}
        boardPages={pages}
        reader={fakeReader()}
        onOpenPage={onOpenPage}
        onPlay={onPlay}
        onClose={() => undefined}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('search-status')).toHaveAttribute('data-status', 'ready'),
    );
    // The lesson's writing was read and kept
    await waitFor(async () => expect((await store.get('a'))?.written).toHaveLength(1));
    await user.type(screen.getByTestId('search-input'), 'sunlight');
    const results = screen.getAllByTestId('search-result');
    expect(results.map((r) => r.dataset.source)).toEqual(['board', 'lesson']);
    expect(results[1]).toHaveTextContent('Said at 0:04 · Lesson a');
    expect(results[1].querySelector('mark')).toHaveTextContent('sunlight');
    await user.click(results[1]);
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), 4000);
    await user.click(results[0]);
    expect(onOpenPage).toHaveBeenCalledWith(1);
    await user.clear(screen.getByTestId('search-input'));
    await user.type(screen.getByTestId('search-input'), 'volcano');
    expect(screen.getByTestId('search-none')).toHaveTextContent('volcano');
    // Water cycle was written in the lesson
    await user.clear(screen.getByTestId('search-input'));
    await act(async () => user.type(screen.getByTestId('search-input'), 'water cycle'));
    expect(screen.getAllByTestId('search-result')[0]).toHaveTextContent(
      'Written on page 1 · Lesson a',
    );
  });
});
