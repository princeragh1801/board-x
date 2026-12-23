import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SceneItem } from '../../canvas/types';
import { BoardSession } from '../../board/BoardSession';
import { BoardStore } from '../../storage/BoardStore';
import { FakeCanvasEngine } from '../../test/FakeCanvasEngine';
import { QuizComposer } from '../quiz/QuizComposer';
import { lessonFrame, lessonPages, type LessonLabels } from './layout';
import { LessonFromPhoto, type PhotoReader } from './LessonFromPhoto';
import { buildOutline, type LessonOutline, type OcrLine } from './outline';
import { lessonQuestions, saveLessonQuestions } from './questions';

const labels: LessonLabels = {
  untitled: 'New lesson',
  overview: 'In this lesson',
  quickCheck: 'Quick check',
  photo: 'From the textbook',
  part: (n) => `Part ${n}`,
  continued: (h) => `${h} (continued)`,
};
const photo = {
  dataUrl: 'data:image/png;base64,AA',
  mimeType: 'image/png',
  width: 800,
  height: 1200,
};
const frame = { x: 0, y: 0, width: 1600, height: 900 };

const outline: LessonOutline = {
  title: 'Life Processes',
  sections: [
    { heading: '6.1 Nutrition', points: ['Plants make food.', 'Animals eat food.'] },
    { heading: null, points: ['Point one.', 'Point two.'] },
  ],
  questions: [{ question: 'The pigment is called ______.', answer: 'chlorophyll' }],
  confidence: 90,
  words: 20,
};

const texts = (items: SceneItem[]) => items.flatMap((i) => (i.kind === 'text' ? [i.text] : []));

describe('lesson pages', () => {
  test('title page, one page per section, quick check, then the photo', () => {
    const pages = lessonPages(
      outline,
      { title: '', quickCheck: true, photos: [photo] },
      labels,
      frame,
    );
    expect(pages.map(texts)).toEqual([
      ['Life Processes', 'In this lesson', '•  6.1 Nutrition', '•  Part 2'],
      ['6.1 Nutrition', '•  Plants make food.', '•  Animals eat food.'],
      ['Part 2', '•  Point one.', '•  Point two.'],
      ['Quick check', '1.  The pigment is called ______.'],
      ['From the textbook'],
    ]);
    const image = pages[4].find((i) => i.kind === 'image');
    expect(image).toMatchObject({ kind: 'image', locked: true });
  });

  test('the teacher’s title and choices win', () => {
    const pages = lessonPages(
      outline,
      { title: 'My lesson', include: [false, true], quickCheck: false, photos: [] },
      labels,
      frame,
    );
    expect(pages.map((p) => texts(p)[0])).toEqual(['My lesson', 'Part 2']);
  });

  test('long sections continue on a new page; text stays inside the frame and readable', () => {
    const many = {
      ...outline,
      sections: [{ heading: 'Long', points: Array.from({ length: 12 }, (_, i) => `Point ${i}.`) }],
    };
    const f = lessonFrame({ x: 100, y: 50, width: 1920, height: 1080 });
    const pages = lessonPages(many, { title: '', quickCheck: false, photos: [] }, labels, f);
    expect(pages.map((p) => texts(p)[0])).toEqual([
      'Life Processes',
      'Long',
      'Long (continued)',
      'Long (continued)',
    ]);
    for (const item of pages.flat()) {
      if (item.kind !== 'text') continue;
      expect(item.x).toBeGreaterThanOrEqual(f.x);
      expect(item.y).toBeLessThan(f.y + f.height);
      // Readable from the back of the room on a 1080p panel
      expect(item.fontSize).toBeGreaterThanOrEqual(36);
    }
  });

  test('no title read gives the untitled label', () => {
    const pages = lessonPages(
      { ...outline, title: '' },
      { title: ' ', quickCheck: false, photos: [] },
      labels,
      frame,
    );
    expect(texts(pages[0])[0]).toBe('New lesson');
  });
});

function setup(reader: PhotoReader) {
  const store = new BoardStore();
  const engine = new FakeCanvasEngine();
  const session = new BoardSession(store, engine);
  const onClose = vi.fn();
  render(
    <LessonFromPhoto
      engine={engine}
      session={session}
      uiLanguage="en"
      onClose={onClose}
      reader={reader}
    />,
  );
  return { store, engine, session, onClose, user: userEvent.setup() };
}

const lines: OcrLine[] = [
  ['Life Processes', 60, 1],
  ['6.1 Nutrition', 40, 2],
  ['Green plants make their own food.', 28, 3],
  ['The green pigment in leaves is called chlorophyll.', 28, 3],
  ['6.2 Respiration', 40, 4],
  ['Food is broken down to release energy.', 28, 5],
].map(([text, height, paragraph], i) => ({
  text: text as string,
  height: height as number,
  paragraph: paragraph as number,
  confidence: 88,
  top: i * 50,
}));

const fakeReader = (result: OcrLine[] = lines): PhotoReader & { langs: string[] } => {
  const langs: string[] = [];
  return {
    langs,
    canRead: () => true,
    read: async (files, lang, onPhoto) => {
      langs.push(lang);
      files.forEach((_, i) => onPhoto(i + 1));
      return { lines: result, photos: files.map(() => photo) };
    },
  };
};

const pickPhotos = async (n = 1) => {
  const files = Array.from(
    { length: n },
    (_, i) => new File(['x'], `p${i}.jpg`, { type: 'image/jpeg' }),
  );
  await act(async () => {
    fireEvent.change(screen.getByTestId('lesson-photo-input'), { target: { files } });
  });
};

describe('Lesson from textbook photo', () => {
  beforeEach(() => localStorage.clear());

  test('photo → review → pages after the current one, in one undo step', async () => {
    const reader = fakeReader();
    const { session, onClose, user } = setup(reader);
    await user.click(screen.getByRole('radio', { name: 'Hindi' }));
    await user.click(screen.getByRole('radio', { name: 'English' }));
    await pickPhotos(2);
    expect(reader.langs).toEqual(['eng']);

    expect(screen.getByTestId('lesson-photo-title')).toHaveValue('Life Processes');
    const sections = screen.getAllByTestId('lesson-photo-section');
    expect(sections.map((s) => s.textContent)).toEqual([
      '6.1 Nutrition · 2 key points',
      '6.2 Respiration · 1 key point',
    ]);
    expect(screen.getByText('Add a quick check (1 question)')).toBeInTheDocument();
    expect(screen.queryByTestId('lesson-photo-unsure')).not.toBeInTheDocument();

    await user.clear(screen.getByTestId('lesson-photo-title'));
    await user.type(screen.getByTestId('lesson-photo-title'), 'Food and energy');
    await user.click(screen.getByTestId('lesson-photo-make'));

    // Title, 2 sections, quick check, 2 photos — after the first (blank) page
    expect(session.getState().pageIds).toHaveLength(7);
    expect(session.getState().currentIndex).toBe(1);
    expect(onClose).toHaveBeenCalled();
    expect(lessonQuestions()).toEqual([
      { question: 'The green pigment in leaves is called ______.', answer: 'chlorophyll' },
    ]);

    act(() => session.undo());
    expect(session.getState().pageIds).toHaveLength(1);
  });

  test('sections can be left out, and the quick check and photos skipped', async () => {
    const { session, user } = setup(fakeReader());
    await pickPhotos();
    await user.click(screen.getAllByRole('checkbox')[1]); // 6.2 Respiration
    await user.click(screen.getByTestId('lesson-photo-quick'));
    await user.click(screen.getByRole('checkbox', { name: 'Add the photos at the end' }));
    await user.click(screen.getByTestId('lesson-photo-make'));
    expect(session.getState().pageIds).toHaveLength(3); // blank + title + one section
    expect(lessonQuestions()).toEqual([]);
  });

  test('says when the reading is unsure, finds nothing, fails, or cannot run', async () => {
    const unsure = setup(fakeReader(lines.map((l) => ({ ...l, confidence: 50 }))));
    await pickPhotos();
    expect(screen.getByTestId('lesson-photo-unsure')).toBeInTheDocument();
    unsure.onClose();
    document.body.innerHTML = '';

    setup(fakeReader([]));
    await pickPhotos();
    expect(screen.getByTestId('lesson-photo-problem')).toHaveTextContent('No text was found');
    document.body.innerHTML = '';

    setup({ canRead: () => true, read: () => Promise.reject(new Error('boom')) });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await pickPhotos();
    expect(screen.getByTestId('lesson-photo-problem')).toHaveTextContent('Couldn’t read the photo');
    document.body.innerHTML = '';

    setup({ ...fakeReader(), canRead: () => false });
    expect(screen.getByTestId('lesson-photo-problem')).toHaveTextContent('can’t read text');
    expect(screen.queryByTestId('lesson-photo-pick')).not.toBeInTheDocument();
  });

  test('the reader is told the language: Hindi by default for a Hindi UI', async () => {
    const reader = fakeReader();
    const store = new BoardStore();
    const engine = new FakeCanvasEngine();
    render(
      <LessonFromPhoto
        engine={engine}
        session={new BoardSession(store, engine)}
        uiLanguage="hi"
        onClose={() => {}}
        reader={reader}
      />,
    );
    await pickPhotos();
    expect(reader.langs).toEqual(['hin']);
  });
});

test('the Quiz tool offers the lesson’s questions as fill-in-the-blank', async () => {
  saveLessonQuestions(buildOutline(lines).questions);
  const onStart = vi.fn();
  const user = userEvent.setup();
  render(
    <QuizComposer
      suggestions={lessonQuestions()}
      onStart={onStart}
      onReports={() => {}}
      onClose={() => {}}
    />,
  );
  await user.click(screen.getByText('Questions from your photo lesson'));
  await user.click(screen.getByRole('button', { name: /pigment in leaves/ }));
  expect(screen.getByTestId('quiz-question')).toHaveValue(
    'The green pigment in leaves is called ______.',
  );
  await user.click(screen.getByRole('button', { name: /^Start/ }));
  expect(onStart).toHaveBeenCalledWith(
    expect.objectContaining({ kind: 'fill', correct: ['chlorophyll'] }),
  );
});

test('saved questions survive bad storage', () => {
  localStorage.setItem('boardx.lesson.questions', '{bad json');
  expect(lessonQuestions()).toEqual([]);
  localStorage.setItem('boardx.lesson.questions', JSON.stringify([{ question: 1 }]));
  expect(lessonQuestions()).toEqual([]);
});
