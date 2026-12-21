import { act, fireEvent, render, screen, within } from '@testing-library/react';
import * as Y from 'yjs';
import { QuizComposer } from './QuizComposer';
import { ClassActivity } from './ClassActivity';
import { ClassChannel } from './ClassChannel';
import { ReportsDialog } from './Reports';
import { QuizHistory } from './QuizHistory';

afterEach(() => localStorage.clear());

test('the composer refuses an incomplete question and starts a complete one', () => {
  const onStart = vi.fn();
  render(<QuizComposer onStart={onStart} onReports={vi.fn()} onClose={vi.fn()} />);
  fireEvent.click(screen.getByTestId('quiz-start'));
  const problems = screen.getByRole('alert');
  expect(within(problems).getByText('Type a question')).toBeInTheDocument();
  expect(within(problems).getByText('Choose the right answer')).toBeInTheDocument();
  expect(onStart).not.toHaveBeenCalled();

  fireEvent.change(screen.getByTestId('quiz-question'), { target: { value: 'Closest planet?' } });
  ['Venus', 'Mercury', 'Mars'].forEach((text, i) =>
    fireEvent.change(screen.getByRole('textbox', { name: `Choice ${'ABC'[i]}` }), {
      target: { value: text },
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove choice D' }));
  fireEvent.click(screen.getByRole('radio', { name: 'B is the right answer' }));
  fireEvent.click(screen.getByTestId('quiz-start'));
  expect(onStart).toHaveBeenCalledWith({
    kind: 'mcq',
    question: 'Closest planet?',
    options: ['Venus', 'Mercury', 'Mars'],
    correct: 1,
  });
});

test('an exit ticket can start with the built-in question', () => {
  const onStart = vi.fn();
  render(<QuizComposer onStart={onStart} onReports={vi.fn()} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Exit ticket' }));
  fireEvent.click(screen.getByTestId('quiz-start'));
  expect(onStart.mock.calls[0][0]).toMatchObject({
    kind: 'exit',
    question: 'How well did you understand today’s lesson?',
  });
});

function linked() {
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
  return { teacher, student };
}

const controls = { showResults: vi.fn(), reveal: vi.fn(), close: vi.fn(), finish: vi.fn() };

test('a student gives their name once, answers, and the teacher’s card counts it', () => {
  const { teacher, student } = linked();
  teacher.start({ kind: 'mcq', question: 'Closest planet?', options: ['Venus', 'Mercury'] });
  render(
    <>
      <ClassActivity
        role="host"
        channel={teacher}
        sync={null}
        controls={controls}
        answerKey={() => 1}
      />
      <ClassActivity
        role="guest"
        channel={student}
        sync={null}
        controls={controls}
        answerKey={() => undefined}
      />
    </>,
  );
  expect(screen.getByTestId('answered-count')).toHaveTextContent('0 answered');

  const sheet = screen.getByTestId('student-activity');
  fireEvent.change(within(sheet).getByRole('textbox', { name: 'Your name' }), {
    target: { value: 'Asha' },
  });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Continue' }));
  fireEvent.click(within(sheet).getByRole('button', { name: 'B. Mercury' }));
  expect(within(sheet).getByTestId('student-status')).toHaveTextContent('Answer sent');
  expect(screen.getByTestId('answered-count')).toHaveTextContent('1 answered');
  expect(localStorage.getItem('boardx.studentName')).toBe('Asha');

  // Results shown and answer revealed: the student sees they were right
  act(() => {
    teacher.setShowResults(true);
    teacher.close();
    teacher.reveal(1);
  });
  expect(within(sheet).getByTestId('student-status')).toHaveTextContent('Correct, well done!');
  expect(within(sheet).getByRole('button', { name: 'B. Mercury' })).toBeDisabled();
  const bars = screen.getAllByTestId('result-bars')[0];
  expect(bars.querySelector('[data-count="1"]')).toHaveClass('is-correct');
});

test('reports list finished questions and download a spreadsheet', () => {
  const history = new QuizHistory();
  history.save({
    activity: {
      id: 'q1',
      kind: 'tf',
      question: 'The Sun is a star',
      options: [],
      state: 'closed',
      showResults: true,
      revealed: true,
      startedAt: 0,
    },
    key: 0,
    answers: { a: { name: 'Asha', at: 1, choice: 0 }, b: { name: 'Ravi', at: 1, choice: 1 } },
    endedAt: 1,
  });
  const created: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b);
    return 'blob:x';
  });
  URL.revokeObjectURL = vi.fn();
  render(<ReportsDialog history={history} onClose={vi.fn()} />);
  const report = screen.getByTestId('report');
  expect(report).toHaveTextContent('The Sun is a star');
  expect(report).toHaveTextContent('2 answers · 50% correct');
  expect(within(report).getAllByRole('row')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: 'Download spreadsheet (CSV)' }));
  expect(created[0].type).toBe('text/csv');

  fireEvent.click(screen.getByRole('button', { name: 'Delete all reports' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tap again to delete all reports' }));
  expect(screen.getByText(/No finished questions yet/)).toBeInTheDocument();
});
