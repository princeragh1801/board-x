import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FakeCanvasEngine } from '../test/FakeCanvasEngine';
import { LessonRecorder, DRAW_CAPTURE_MS } from './LessonRecorder';
import { LessonStore } from './LessonStore';
import { LessonsDialog } from './LessonsDialog';
import { ReplayPlayer } from './ReplayPlayer';
import { formatDuration, packLesson, unpackLesson, type Lesson } from './lesson';
import { TimelineRecorder } from './timeline';

function pages(initial = 'p1') {
  const listeners = new Set<() => void>();
  return {
    currentPageId: initial,
    subscribe(cb: () => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    go(id: string) {
      this.currentPageId = id;
      listeners.forEach((l) => l());
    },
  };
}

function lessonOf(n: number, everyMs = 1000): Lesson {
  const rec = new TimelineRecorder();
  const els = [];
  rec.capture('p1', { elements: [], files: {} }, 0);
  for (let i = 1; i <= n; i++) {
    els.push({ id: `e${i}`, version: 1, type: 'freedraw', index: `a${i}`, points: [[0, 0]] });
    rec.capture('p1', { elements: [...els], files: {} }, i * everyMs);
  }
  const timeline = rec.finish((n + 1) * everyMs);
  return { id: 'L1', title: 'Fractions', createdAt: 1, duration: timeline.duration, timeline };
}

describe('LessonRecorder', () => {
  afterEach(() => vi.useRealTimers());

  it('records strokes, page switches and changes from elsewhere against its clock', async () => {
    vi.useFakeTimers();
    let clock = 0;
    const engine = new FakeCanvasEngine();
    const source = pages();
    const rec = new LessonRecorder(engine, source, { now: () => clock });
    expect(rec.hasAudio).toBe(false);
    clock = 1000;
    engine.userDraws(); // settled: captured at once
    clock = 1500;
    engine.userEdit(
      { elements: [...engine.scene.elements, { id: 'x', version: 1 }], files: {} },
      false,
    );
    engine.userEdit(
      { elements: [...engine.scene.elements.slice(0, 1), { id: 'x', version: 2 }], files: {} },
      false,
    );
    clock = 1600;
    vi.advanceTimersByTime(DRAW_CAPTURE_MS); // one capture for the unsettled burst
    clock = 3000;
    source.go('p2');
    engine.loadScene({ elements: [{ id: 'remote', version: 1 }], files: {} });
    clock = 4000;
    vi.advanceTimersByTime(1000); // the poll picks up the loaded page
    clock = 5000;
    const { timeline, audio } = await rec.stop();
    expect(audio).toBeUndefined();
    expect(timeline.duration).toBe(5000);
    expect(timeline.events.map((e) => e.t)).toEqual([0, 1000, 1600, 3000, 4000]);
    expect(timeline.events[3].page).toBe('p2');
    // Nothing more is recorded after stop
    engine.userDraws();
    expect(timeline.events).toHaveLength(5);
  });
});

describe('lesson files', () => {
  it('round-trip and refuse other files', async () => {
    const lesson = lessonOf(3);
    const back = unpackLesson(await packLesson(lesson));
    expect(back.timeline).toEqual(lesson.timeline);
    expect(back.audio).toBeUndefined();
    expect(() => unpackLesson(new Uint8Array([1, 2, 3]))).toThrow('not a lesson file');
  });

  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_400)).toBe('1:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
});

describe('ReplayPlayer', () => {
  it('shows the board at the chosen moment and fits the page into view', async () => {
    const engine = new FakeCanvasEngine();
    render(<ReplayPlayer lesson={lessonOf(10)} engine={engine} onClose={() => undefined} />);
    fireEvent.change(screen.getByTestId('replay-seek'), { target: { value: '5500' } });
    await waitFor(() => expect(engine.scene.elements).toHaveLength(5));
    expect(engine.scrollCount).toBeGreaterThan(0);
    expect(screen.getByTestId('replay-time')).toHaveTextContent('0:05 / 0:11');
    fireEvent.change(screen.getByTestId('replay-seek'), { target: { value: '2000' } });
    await waitFor(() => expect(engine.scene.elements).toHaveLength(2));
    expect(screen.getByText(/no voice/)).toBeInTheDocument();
  });

  it('plays, pauses, changes speed and closes with Escape', async () => {
    const engine = new FakeCanvasEngine();
    const onClose = vi.fn();
    render(<ReplayPlayer lesson={lessonOf(10, 50)} engine={engine} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(engine.scene.elements.length).toBeGreaterThan(2), { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByTestId('replay-speed'));
    expect(screen.getByTestId('replay-speed')).toHaveTextContent('1.5×');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('LessonsDialog', () => {
  it('lists saved lessons and deletes one with two taps', async () => {
    const store = new LessonStore(`test-${Math.random()}`);
    await store.save(lessonOf(2));
    await store.save({ ...lessonOf(1), id: 'L2', title: 'Plants', createdAt: 5 });
    const onPlay = vi.fn();
    render(
      <LessonsDialog
        store={store}
        recording={false}
        onRecord={() => undefined}
        onPlay={onPlay}
        onShare={() => undefined}
        onClose={() => undefined}
      />,
    );
    const items = await screen.findAllByTestId('lesson-item');
    expect(items[0]).toHaveTextContent('Plants'); // newest first
    fireEvent.click(screen.getByRole('button', { name: 'Play Fractions' }));
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ id: 'L1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Plants' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tap again to delete Plants' }));
    });
    await waitFor(() => expect(screen.getAllByTestId('lesson-item')).toHaveLength(1));
  });

  it('says when a file is not a lesson, and offers recording when none is running', async () => {
    const store = new LessonStore(`test-${Math.random()}`);
    render(
      <LessonsDialog
        store={store}
        recording={false}
        onRecord={() => undefined}
        onPlay={() => undefined}
        onShare={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(await screen.findByText(/No recordings yet/)).toBeInTheDocument();
    expect(screen.getByTestId('lesson-record')).toBeInTheDocument();
    const file = new File(['nope'], 'x.boardx-lesson');
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new TextEncoder().encode('nope').buffer,
    });
    fireEvent.change(screen.getByTestId('lesson-file-input'), { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('not a BoardX lesson');
  });
});
