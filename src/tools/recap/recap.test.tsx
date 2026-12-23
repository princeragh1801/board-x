import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { saveDay } from '../attendance/attendance';
import type { Activity, ActivityRecord } from '../quiz/model';
import { RecapDialog } from './RecapDialog';
import {
  boardTopics,
  quizScore,
  recapMessage,
  rememberReplayLink,
  replayLinkFor,
  savedClassName,
  whatsAppLink,
  type RecapLabels,
} from './recap';

const labels: RecapLabels = {
  heading: (c, d) => (c ? `${c}: today (${d})` : `Today (${d})`),
  topics: 'We learnt:',
  homework: 'Homework:',
  replay: 'Watch again:',
  attendance: (p, n) => `${p} of ${n} present.`,
  quiz: (p, q) => `Quiz: ${p}% right (${q}).`,
};

const mcq: Activity = {
  id: 'q1',
  kind: 'mcq',
  question: 'Closest planet?',
  options: ['Venus', 'Mercury'],
  state: 'closed',
  showResults: false,
  revealed: true,
  startedAt: 0,
};
const ans = (choice: number) => ({ name: 'x', at: 1, choice });
const DAY = new Date(2026, 11, 23, 10);
const at = (h: number) => new Date(2026, 11, 23, h).getTime();

beforeEach(() => localStorage.clear());

describe('recap message', () => {
  test('has the heading, topics, homework, link and class figures, in that order', () => {
    const text = recapMessage(
      {
        className: ' 7B ',
        date: 'Wednesday 23 December',
        topics: ['Photosynthesis', ' ', 'Leaves '],
        homework: ' Page 12, questions 1–3 ',
        replayLink: 'https://board.example/?lesson=abc',
        attendance: { present: 27, total: 30 },
        quiz: { percent: 80, questions: 2 },
      },
      labels,
    );
    expect(text).toBe(
      [
        '*7B: today (Wednesday 23 December)*',
        'We learnt:\n• Photosynthesis\n• Leaves',
        'Homework:\nPage 12, questions 1–3',
        'Watch again:\nhttps://board.example/?lesson=abc',
        '27 of 30 present.\nQuiz: 80% right (2).',
      ].join('\n\n'),
    );
  });

  test('leaves out what is missing', () => {
    expect(
      recapMessage({ className: '', date: 'Today', topics: [], homework: 'Read' }, labels),
    ).toBe('*Today (Today)*\n\nHomework:\nRead');
  });

  test('the WhatsApp link carries the whole message', () => {
    const link = whatsAppLink('*Hi* & ok\nनमस्ते');
    expect(link.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(link.slice('https://wa.me/?text='.length))).toBe('*Hi* & ok\nनमस्ते');
  });
});

describe('quiz score', () => {
  const records: ActivityRecord[] = [
    // 2 of 3 right
    { activity: mcq, key: 1, answers: { a: ans(1), b: ans(1), c: ans(0) }, endedAt: at(9) },
    // 1 of 1 right; an invalid answer does not count
    { activity: { ...mcq, id: 'q2' }, key: 0, answers: { a: ans(0), b: ans(7) }, endedAt: at(11) },
    // a poll is not graded; yesterday's quiz is another day
    { activity: { ...mcq, id: 'p', kind: 'poll' }, answers: { a: ans(0) }, endedAt: at(9) },
    { activity: { ...mcq, id: 'old' }, key: 1, answers: { a: ans(0) }, endedAt: at(9) - 86400000 },
    // no key: cannot be marked
    { activity: { ...mcq, id: 'nokey' }, answers: { a: ans(0) }, endedAt: at(9) },
  ];

  test("counts only today's graded answers", () => {
    expect(quizScore(records, at(0), at(24))).toEqual({ percent: 75, questions: 2 });
  });

  test('no graded questions gives nothing', () => {
    expect(quizScore(records.slice(2), at(0), at(24))).toBeNull();
  });
});

test('board topics are page headings, without repeats, bullets or sentences', () => {
  expect(
    boardTopics([
      ['Photosynthesis\nhow plants make food', 'other text'],
      [],
      ['Photosynthesis (continued)'],
      ['• a bullet first'],
      ['3 + 4 = 7'],
      [
        'A very long first line that is really a whole sentence of the lesson and not a heading at all',
      ],
      ['Parts of a leaf'],
    ]),
  ).toEqual(['Photosynthesis', 'Parts of a leaf']);
  expect(boardTopics([['a'], ['b'], ['c']], 2)).toEqual(['a', 'b']);
});

test('the recording link is offered only on the day it was shared', () => {
  rememberReplayLink('https://x/?lesson=1', '2026-12-23');
  expect(replayLinkFor('2026-12-23')).toBe('https://x/?lesson=1');
  expect(replayLinkFor('2026-12-24')).toBe('');
  localStorage.setItem('boardx.recap.replay', 'broken');
  expect(replayLinkFor('2026-12-23')).toBe('');
});

describe('recap dialog', () => {
  const open = (records: ActivityRecord[] = []) => {
    const onCopied = vi.fn();
    render(
      <RecapDialog
        pages={[['Photosynthesis'], ['Parts of a leaf']]}
        records={records}
        onClose={() => {}}
        onCopied={onCopied}
        today={DAY}
      />,
    );
    return { onCopied, message: () => screen.getByTestId('recap-message').textContent };
  };

  test('starts from the board, adds homework, and copies the message', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { onCopied, message } = open();
    expect(screen.getByTestId('recap-topics')).toHaveValue('Photosynthesis\nParts of a leaf');
    await user.type(screen.getByTestId('recap-class'), '7B');
    await user.type(screen.getByTestId('recap-homework'), 'Draw a leaf');
    expect(message()).toBe(
      '*7B: today in class (Wednesday, December 23)*\n\nToday we learnt:\n• Photosynthesis\n• Parts of a leaf\n\nHomework:\nDraw a leaf',
    );
    expect(screen.getByTestId('recap-whatsapp')).toHaveAttribute('href', whatsAppLink(message()!));
    await user.click(screen.getByTestId('recap-copy'));
    expect(writeText).toHaveBeenCalledWith(message());
    expect(onCopied).toHaveBeenCalled();
    // The class is remembered for next time
    expect(savedClassName()).toBe('7B');
  });

  test("includes today's attendance and quiz, each can be left out", async () => {
    const user = userEvent.setup();
    saveDay({ date: '2026-12-23', present: [1, 2, 3], total: 4, names: [] });
    const { message } = open([
      { activity: mcq, key: 1, answers: { a: ans(1), b: ans(0) }, endedAt: at(9) },
    ]);
    expect(message()).toContain('3 of 4 students were present.');
    expect(message()).toContain('Class quiz: 50% of answers were right (1 question).');
    await user.click(screen.getByTestId('recap-with-attendance'));
    await user.click(screen.getByTestId('recap-with-quiz'));
    expect(message()).not.toContain('present');
    expect(message()).not.toContain('quiz');
  });

  test("offers today's recording; a link that is not a web address is left out", async () => {
    const user = userEvent.setup();
    rememberReplayLink('https://board.example/?lesson=abc', '2026-12-23');
    const { message } = open();
    expect(screen.getByTestId('recap-replay')).toHaveValue('https://board.example/?lesson=abc');
    expect(message()).toContain('Watch the lesson again:\nhttps://board.example/?lesson=abc');
    await user.clear(screen.getByTestId('recap-replay'));
    await user.type(screen.getByTestId('recap-replay'), 'not a link');
    expect(message()).not.toContain('Watch');
  });

  test('nothing to send without topics or homework; a QR code for sending from a phone', async () => {
    const user = userEvent.setup();
    open();
    await user.clear(screen.getByTestId('recap-topics'));
    expect(screen.getByTestId('recap-message')).toHaveTextContent('Add a topic or homework');
    expect(screen.queryByTestId('recap-copy')).toBeNull();
    await user.type(screen.getByTestId('recap-homework'), 'Read page 4');
    await user.click(screen.getByTestId('recap-qr-toggle'));
    expect(screen.getByTestId('join-qr')).toHaveAttribute(
      'data-text',
      screen.getByTestId('recap-whatsapp').getAttribute('href'),
    );
    // Too long to scan from across the room: say so instead
    await user.click(screen.getByTestId('recap-homework'));
    await user.paste(' and more'.repeat(150));
    expect(screen.queryByTestId('join-qr')).toBeNull();
    expect(screen.getByTestId('recap-qr-long')).toBeInTheDocument();
  });
});
