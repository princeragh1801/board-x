import * as Y from 'yjs';
import {
  draftProblems,
  isCorrect,
  normalizeText,
  parseAccepted,
  reportCsv,
  tally,
  validAnswer,
  type Activity,
  type ActivityRecord,
} from './model';
import { ClassChannel } from './ClassChannel';
import { QuizHistory } from './QuizHistory';

const base: Activity = {
  id: 'q1',
  kind: 'mcq',
  question: 'Closest planet to the Sun?',
  options: ['Venus', 'Mercury', 'Mars'],
  state: 'open',
  showResults: false,
  revealed: false,
  startedAt: Date.UTC(2026, 11, 22, 9, 30),
};
const ans = (extra: object, name = 'Asha') => ({ name, at: 1, ...extra });

test('a draft says what is missing before it can start', () => {
  expect(draftProblems({ kind: 'mcq', question: '', options: ['a', ''] })).toEqual([
    'question',
    'options',
    'correct',
  ]);
  expect(draftProblems({ kind: 'mcq', question: 'Q', options: ['a', 'b'], correct: 1 })).toEqual(
    [],
  );
  expect(draftProblems({ kind: 'tf', question: 'Q', options: [], correct: 0 })).toEqual([]);
  expect(draftProblems({ kind: 'poll', question: 'Q', options: ['a', 'b'] })).toEqual([]);
  expect(draftProblems({ kind: 'fill', question: 'Q', options: [], correct: [' '] })).toEqual([
    'accepted',
  ]);
  expect(draftProblems({ kind: 'exit', question: '', options: [] })).toEqual([]);
});

test('fill-in answers match ignoring case and extra spaces', () => {
  expect(normalizeText('  The   Sun ')).toBe('the sun');
  expect(parseAccepted('photosynthesis, photo synthesis;\nPhotosynthesis')).toEqual([
    'photosynthesis',
    'photo synthesis',
    'Photosynthesis',
  ]);
  expect(isCorrect('fill', ['Photo synthesis'], ans({ text: 'photo  SYNTHESIS ' }))).toBe(true);
  expect(isCorrect('fill', ['photosynthesis'], ans({ text: 'respiration' }))).toBe(false);
  expect(isCorrect('mcq', 1, ans({ choice: 1 }))).toBe(true);
  expect(isCorrect('poll', 1, ans({ choice: 1 }))).toBeNull();
  expect(isCorrect('mcq', undefined, ans({ choice: 1 }))).toBeNull();
});

test('only well-formed answers count', () => {
  expect(validAnswer(base, ans({ choice: 2 }))).toBe(true);
  expect(validAnswer(base, ans({ choice: 3 }))).toBe(false);
  expect(validAnswer(base, ans({ choice: 1.5 }))).toBe(false);
  expect(validAnswer({ kind: 'tf', options: [] }, ans({ choice: 1 }))).toBe(true);
  expect(validAnswer({ kind: 'fill', options: [] }, ans({ text: '  ' }))).toBe(false);
  expect(validAnswer({ kind: 'exit', options: [] }, ans({ rating: 6 }))).toBe(false);
});

test('results are tallied for each kind of question', () => {
  const mcq = tally(base, 1, [
    ans({ choice: 1 }),
    ans({ choice: 1 }),
    ans({ choice: 0 }),
    ans({ choice: 9 }),
  ]);
  expect(mcq).toMatchObject({ answered: 3, counts: [1, 2, 0], correct: 2 });

  const fill = tally(
    { kind: 'fill', options: [] },
    ['Mercury'],
    [ans({ text: 'mercury' }), ans({ text: 'Mercury ' }), ans({ text: 'Venus' })],
  );
  expect(fill.groups).toEqual([
    { text: 'mercury', count: 2, correct: true },
    { text: 'Venus', count: 1, correct: false },
  ]);

  const exit = tally({ kind: 'exit', options: [] }, undefined, [
    ans({ rating: 5, text: 'Planets orbit the Sun' }),
    ans({ rating: 3 }),
  ]);
  expect(exit).toMatchObject({
    ratings: [0, 0, 1, 0, 1],
    averageRating: 4,
    texts: ['Planets orbit the Sun'],
    correct: null,
  });
});

test('the report spreadsheet has one row per answer, safely quoted', () => {
  const record: ActivityRecord = {
    activity: { ...base, question: 'Closest planet, to the "Sun"?' },
    key: 1,
    answers: { s2: ans({ choice: 0 }, 'Ravi'), s1: ans({ choice: 1 }, 'Asha') },
    endedAt: 0,
  };
  const csv = reportCsv([record], {
    header: ['Date', 'Question', 'Type', 'Student', 'Answer', 'Correct'],
    kinds: {
      mcq: 'Multiple choice',
      tf: 'True or false',
      fill: 'Fill in',
      poll: 'Poll',
      exit: 'Exit ticket',
    },
    yes: 'Yes',
    no: 'No',
    trueLabel: 'True',
    falseLabel: 'False',
  });
  expect(csv.split('\n')).toEqual([
    'Date,Question,Type,Student,Answer,Correct',
    '2026-12-22 09:30,"Closest planet, to the ""Sun""?",Multiple choice,Asha,B: Mercury,Yes',
    '2026-12-22 09:30,"Closest planet, to the ""Sun""?",Multiple choice,Ravi,A: Venus,No',
    '',
  ]);
});

test('students can answer only the open question, and the key stays with the teacher', () => {
  const teacher = new ClassChannel();
  const student = new ClassChannel();
  teacher.doc.on(
    'update',
    (u: Uint8Array, o: unknown) => o !== 'net' && Y.applyUpdate(student.doc, u, 'net'),
  );
  student.doc.on(
    'update',
    (u: Uint8Array, o: unknown) => o !== 'net' && Y.applyUpdate(teacher.doc, u, 'net'),
  );
  const history = new QuizHistory();

  const a = teacher.start({ kind: 'tf', question: 'The Sun is a star', options: [], correct: 0 });
  history.setKey(a.id, 0);
  expect(student.activity()).toMatchObject({ kind: 'tf', state: 'open' });
  expect(student.activity()?.correct).toBeUndefined();
  expect(student.submit('me', ans({ choice: 5 }))).toBe(false); // not a valid choice
  expect(student.submit('me', ans({ choice: 1 }))).toBe(true);
  expect(teacher.answerOf(a.id, 'me')?.choice).toBe(1);

  teacher.close();
  expect(student.submit('me', ans({ choice: 0 }))).toBe(false);
  teacher.reveal(history.key(a.id));
  expect(student.activity()?.correct).toBe(0);

  history.save({
    activity: teacher.activity()!,
    key: 0,
    answers: teacher.answers(a.id),
    endedAt: 2,
  });
  history.save({
    activity: teacher.activity()!,
    key: 0,
    answers: teacher.answers(a.id),
    endedAt: 3,
  });
  expect(history.list()).toHaveLength(1); // saving again replaces

  teacher.clear();
  expect(student.activity()).toBeNull();
  expect(student.answers(a.id)).toEqual({});
});
