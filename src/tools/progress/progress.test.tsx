import 'fake-indexeddb/auto';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as Y from 'yjs';
import { persistToIndexedDb } from '../../storage/persistence';
import {
  ClassListStore,
  resetSharedClassLists,
  sharedClassLists,
} from '../classroom/ClassListStore';
import { QuizHistory } from '../quiz/QuizHistory';
import type { ActivityRecord } from '../quiz/model';
import { ClassProgress } from './ClassProgress';
import {
  balancedHouses,
  dayKey,
  houseTotals,
  leaders,
  newProgress,
  quizWinners,
  streaks,
  studentRows,
  type ClassProgress as Progress,
  type PointEvent,
} from './model';
import {
  ProgressStore,
  resetSharedProgress,
  sharedProgress,
  sharedProgressReady,
} from './ProgressStore';
import { awardQuizPoints, useQuizPoints } from './quizPoints';

const ev = (day: string, points: number, who: Partial<PointEvent>): PointEvent => ({
  id: `${day}-${Math.random()}`,
  at: 0,
  day,
  points,
  ...who,
});

describe('class progress model', () => {
  it('adds up house points, most first, and keeps a student’s points with their house then', () => {
    const p: Progress = {
      ...newProgress('c', 0),
      members: { Asha: 'h2' },
      events: [
        ev('2026-01-05', 1, { house: 'h1' }),
        ev('2026-01-05', 1, { house: 'h2', student: 'Asha' }),
        ev('2026-01-06', 5, { house: 'h2' }),
        ev('2026-01-06', -1, { house: 'h1' }),
      ],
    };
    expect(houseTotals(p).map((x) => [x.house.id, x.points])).toEqual([
      ['h2', 6],
      ['h1', 0],
      ['h3', 0],
      ['h4', 0],
    ]);
  });

  it('counts streaks over lesson days, so weekends and holidays don’t break them', () => {
    const p: Progress = {
      ...newProgress('c', 0),
      events: [
        // Friday, then Monday (no lesson over the weekend), then Tuesday
        ev('2026-01-02', 1, { student: 'Asha' }),
        ev('2026-01-02', 1, { student: 'Ravi' }),
        ev('2026-01-05', 1, { student: 'Asha' }),
        ev('2026-01-05', 1, { house: 'h1' }),
        ev('2026-01-06', 1, { student: 'Asha' }),
        ev('2026-01-06', 1, { student: 'Ravi' }),
      ],
    };
    // Ravi missed Monday's lesson, so his streak restarted on Tuesday
    expect(streaks(p, ['Asha', 'Ravi', 'Meera'], '2026-01-06')).toEqual({
      Asha: 3,
      Ravi: 1,
      Meera: 0,
    });
    // On Wednesday, before anyone has earned a point, yesterday's streaks are still alive...
    const wed = { ...p, events: [...p.events, ev('2026-01-07', 1, { student: 'Meera' })] };
    expect(streaks(wed, ['Asha', 'Ravi'], '2026-01-07')).toEqual({ Asha: 3, Ravi: 1 });
    // ...but missing a whole lesson ends them
    expect(streaks(wed, ['Asha'], '2026-01-08')).toEqual({ Asha: 0 });
    // Taking a point away doesn't count as earning one
    const minus = { ...p, events: [ev('2026-01-06', -1, { student: 'Asha' })] };
    expect(streaks(minus, ['Asha'], '2026-01-06').Asha).toBe(0);
  });

  it('lists students with points, streaks and houses, and picks the leaders', () => {
    const p: Progress = {
      ...newProgress('c', 0),
      members: { Ravi: 'h3' },
      events: [
        ev('2026-01-05', 1, { student: 'Ravi' }),
        ev('2026-01-06', 1, { student: 'Ravi' }),
        ev('2026-01-06', 2, { student: 'Asha' }),
      ],
    };
    const rows = studentRows(p, ['Asha', 'Ravi', 'Meera'], '2026-01-06');
    expect(rows.map((r) => [r.name, r.points, r.streak, r.house?.id])).toEqual([
      ['Asha', 2, 1, undefined],
      ['Ravi', 2, 2, 'h3'],
      ['Meera', 0, 0, undefined],
    ]);
    // Same points: the longer streak goes first; no points, not on the board
    expect(leaders(rows).map((r) => r.name)).toEqual(['Ravi', 'Asha']);
  });

  it('sorts students into houses evenly', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const members = balancedHouses(names, newProgress('c', 0).houses, () => 0.3);
    const sizes = Object.values(members).reduce<Record<string, number>>(
      (acc, h) => ({ ...acc, [h]: (acc[h] ?? 0) + 1 }),
      {},
    );
    expect(Object.keys(members).sort()).toEqual(names);
    expect(Object.values(sizes).sort()).toEqual([1, 2, 2, 2]);
  });

  it('gives quiz points only for right answers from students on the list', () => {
    const record: ActivityRecord = {
      activity: {
        id: 'q1',
        kind: 'mcq',
        question: '2 + 2?',
        options: ['3', '4'],
        state: 'closed',
        showResults: false,
        revealed: false,
        startedAt: 0,
      },
      key: 1,
      answers: {
        s1: { name: '  asha ', at: 1, choice: 1 },
        s2: { name: 'Ravi', at: 1, choice: 0 },
        s3: { name: 'Visitor', at: 1, choice: 1 },
        'card-3': { name: 'Meera', at: 1, choice: 1 },
      },
      endedAt: 10,
    };
    expect(quizWinners(record, ['Asha', 'Ravi', 'Meera'])).toEqual(['Asha', 'Meera']);
    const poll = { ...record, activity: { ...record.activity, kind: 'poll' as const } };
    expect(quizWinners(poll, ['Asha', 'Ravi', 'Meera'])).toEqual([]);
  });

  it('uses the local calendar day', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
  });
});

describe('progress store', () => {
  it('awards, undoes the last award, and gives each quiz’s points only once', () => {
    let now = new Date(2026, 0, 5, 9).getTime();
    const store = new ProgressStore(new Y.Doc(), () => now);
    store.start('5b');
    store.setMember('5b', 'Asha', 'h2');
    store.award('5b', { points: 1, student: 'Asha' });
    store.award('5b', { points: 1, house: 'h1' });
    expect(store.get('5b')!.events.map((e) => [e.house, e.student])).toEqual([
      ['h2', 'Asha'],
      ['h1', undefined],
    ]);
    expect(store.undoLast('5b')).toMatchObject({ house: 'h1' });
    expect(houseTotals(store.get('5b')!)[0]).toMatchObject({ points: 1, house: { id: 'h2' } });

    const list = { id: '5b', name: '5B', names: ['Asha', 'Ravi'], updatedAt: 0 };
    const quiz = (id: string, endedAt: number): ActivityRecord => ({
      activity: {
        id,
        kind: 'tf',
        question: 'Q',
        options: [],
        state: 'closed',
        showResults: false,
        revealed: false,
        startedAt: 0,
      },
      key: 0,
      answers: { a: { name: 'Ravi', at: 0, choice: 0 } },
      endedAt,
    });
    now += 1000;
    // A quiz from before progress started doesn't count
    expect(awardQuizPoints(store, [quiz('old', 0), quiz('q1', now)], list)).toBe(1);
    expect(awardQuizPoints(store, [quiz('old', 0), quiz('q1', now)], list)).toBe(0);
    store.setQuizPoints('5b', false);
    expect(awardQuizPoints(store, [quiz('q2', now)], list)).toBe(0);
    // Another class is untouched
    expect(store.get('3a')).toBeNull();
    expect(store.undoLast('3a')).toBeNull();
  });

  it('keeps points across sessions (saved on the device)', async () => {
    const first = new ProgressStore(new Y.Doc());
    const p1 = persistToIndexedDb(first.doc, 'test-progress');
    await p1.ready;
    first.start('5b');
    first.renameHouse('5b', 'h1', 'Tagore');
    first.award('5b', { points: 3, house: 'h1' });
    await new Promise((r) => setTimeout(r, 50));
    await p1.destroy();

    const second = new ProgressStore(new Y.Doc());
    const p2 = persistToIndexedDb(second.doc, 'test-progress');
    await p2.ready;
    const p = second.get('5b')!;
    expect(p.houses[0].name).toBe('Tagore');
    expect(houseTotals(p)[0]).toMatchObject({ points: 3, house: { id: 'h1' } });
    await p2.destroy();
  });
});

describe('class points widget', () => {
  it('gives house and student points, sorts into houses, shows the leaderboard and undoes', async () => {
    const user = userEvent.setup();
    const lists = new ClassListStore();
    lists.save({ name: 'Class 5B', names: ['Asha', 'Ravi', 'Meera'] });
    const store = new ProgressStore();
    render(<ClassProgress store={store} classLists={lists} />);

    await user.click(screen.getByRole('button', { name: 'Give Blue a point' }));
    await user.click(screen.getByRole('button', { name: 'Give Blue a point' }));
    await user.click(screen.getByRole('button', { name: 'Take a point from Red' }));
    const houses = screen.getAllByTestId('house');
    expect(houses.map((h) => within(h).getByTestId('house-points').textContent)).toEqual([
      '-1',
      '2',
      '0',
      '0',
    ]);
    expect(screen.getByTestId('progress-status')).toHaveTextContent('−1 for Red');

    await user.click(screen.getByRole('radio', { name: 'Students' }));
    await user.click(screen.getByRole('button', { name: 'Sort into houses' }));
    const id = lists.lists()[0].id;
    expect(Object.keys(store.get(id)!.members).sort()).toEqual(['Asha', 'Meera', 'Ravi']);
    await user.click(screen.getByRole('button', { name: 'Give Ravi a point' }));
    const ravi = screen.getAllByTestId('student').find((s) => s.dataset.name === 'Ravi')!;
    expect(within(ravi).getByTestId('student-points')).toHaveTextContent('1');
    // Ravi's point also counts for his house
    expect(store.get(id)!.events.at(-1)!.house).toBe(store.get(id)!.members.Ravi);

    // Move Ravi to Green and rename it
    await user.click(screen.getByRole('button', { name: 'Edit houses' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'House for Ravi' }), 'h3');
    const green = screen.getAllByTestId('house-name')[2];
    await user.type(green, 'Tagore');
    await user.tab();
    expect(store.get(id)!.members.Ravi).toBe('h3');
    expect(store.get(id)!.houses[2].name).toBe('Tagore');
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await user.click(screen.getByRole('radio', { name: 'Leaderboard' }));
    const board = screen.getByTestId('leaderboard');
    expect(
      within(board)
        .getAllByTestId('leader-student')
        .map((s) => s.textContent),
    ).toEqual(['Ravi1 point']);
    expect(within(board).getAllByTestId('leader-house')[0]).toHaveTextContent('Blue');

    await user.click(screen.getByRole('button', { name: 'Undo last point' }));
    expect(screen.getByTestId('progress-status')).toHaveTextContent('Undone: +1 for Ravi');
    expect(within(board).getByText(/No points yet/)).toBeInTheDocument();
  });
});

describe('quiz points on the teacher’s device', () => {
  afterEach(async () => {
    await resetSharedProgress();
    await resetSharedClassLists();
  });

  it('gives a point to each student who got a closed question right', async () => {
    const list = sharedClassLists().save({ name: '5B', names: ['Asha', 'Ravi'] });
    await sharedProgressReady();
    sharedProgress().start(list.id);
    const history = new QuizHistory();
    function Host() {
      useQuizPoints(history);
      return null;
    }
    render(<Host />);
    history.save({
      activity: {
        id: 'q9',
        kind: 'mcq',
        question: 'Q',
        options: ['a', 'b'],
        state: 'closed',
        showResults: false,
        revealed: false,
        startedAt: 0,
      },
      key: 0,
      answers: { x: { name: 'Ravi', at: 0, choice: 0 }, y: { name: 'Asha', at: 0, choice: 1 } },
      endedAt: Date.now() + 1,
    });
    await waitFor(() =>
      expect(
        sharedProgress()
          .get(list.id)!
          .events.map((e) => e.student),
      ).toEqual(['Ravi']),
    );
  });
});
