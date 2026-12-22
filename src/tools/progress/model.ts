/**
 * Class progress (T27): house points, student points and streaks that carry across lessons.
 * Everything is worked out from a log of point events, so nothing is lost when a student moves
 * house, and the last award can always be undone. Pure logic only.
 */
import type { ActivityRecord } from '../quiz/model';
import { isCorrect, normalizeText } from '../quiz/model';
import { shuffle, type Rng } from '../classroom/random';

export interface House {
  id: string;
  /** Empty: show the translated name of its colour */
  name: string;
  color: string;
}

export interface PointEvent {
  id: string;
  at: number;
  /** Local date (YYYY-MM-DD): one lesson day */
  day: string;
  points: number;
  /** The house the points count for (a student's house at the time of the award) */
  house?: string;
  student?: string;
  /** Where automatic points came from, e.g. `quiz:<activity id>` (each source counts once) */
  source?: string;
}

export interface ClassProgress {
  classId: string;
  houses: House[];
  /** Student name → house id */
  members: Record<string, string>;
  events: PointEvent[];
  /** When progress started for this class: older quizzes don't give points */
  since: number;
  /** Right quiz answers give 1 point each */
  quizPoints: boolean;
}

/** Red, blue, green, yellow (a deep amber): distinct, and white icons on them are at least 3:1. */
export const HOUSE_COLORS = ['#c92a2a', '#1864ab', '#2b8a3e', '#c96a00'] as const;
export const HOUSE_COLOR_NAMES = ['red', 'blue', 'green', 'yellow'] as const;

export function defaultHouses(): House[] {
  return HOUSE_COLORS.map((color, i) => ({ id: `h${i + 1}`, name: '', color }));
}

export function newProgress(classId: string, now: number): ClassProgress {
  return {
    classId,
    houses: defaultHouses(),
    members: {},
    events: [],
    since: now,
    quizPoints: true,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar day of a time, as YYYY-MM-DD. */
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Points per house, most first (ties keep house order). */
export function houseTotals(p: ClassProgress): { house: House; points: number }[] {
  const sums = new Map<string, number>();
  for (const e of p.events) if (e.house) sums.set(e.house, (sums.get(e.house) ?? 0) + e.points);
  return p.houses
    .map((house) => ({ house, points: sums.get(house.id) ?? 0 }))
    .sort((a, b) => b.points - a.points);
}

/**
 * How many lessons in a row each student has earned points. A lesson day is any day the class
 * got points, so weekends and holidays don't break a streak. Today doesn't count against a
 * student who hasn't earned anything yet today: their streak is still alive.
 */
export function streaks(p: ClassProgress, names: readonly string[], today: string) {
  const days = [...new Set(p.events.map((e) => e.day))].sort().reverse();
  const earned = new Map<string, Set<string>>();
  for (const e of p.events) {
    if (!e.student || e.points <= 0) continue;
    if (!earned.has(e.student)) earned.set(e.student, new Set());
    earned.get(e.student)!.add(e.day);
  }
  const out: Record<string, number> = {};
  for (const name of names) {
    const mine = earned.get(name) ?? new Set<string>();
    let i = days[0] === today && !mine.has(today) ? 1 : 0;
    let n = 0;
    while (i < days.length && mine.has(days[i])) {
      n++;
      i++;
    }
    out[name] = n;
  }
  return out;
}

export interface StudentRow {
  name: string;
  points: number;
  streak: number;
  house?: House;
}

/** Every student on the class list, in list order, with points, streak and house. */
export function studentRows(
  p: ClassProgress,
  names: readonly string[],
  today: string,
): StudentRow[] {
  const sums = new Map<string, number>();
  for (const e of p.events)
    if (e.student) sums.set(e.student, (sums.get(e.student) ?? 0) + e.points);
  const s = streaks(p, names, today);
  const houses = new Map(p.houses.map((h) => [h.id, h]));
  return names.map((name) => ({
    name,
    points: sums.get(name) ?? 0,
    streak: s[name],
    house: houses.get(p.members[name]),
  }));
}

/** The top students by points (then by streak), leaving out students with no points. */
export function leaders(rows: readonly StudentRow[], count = 5): StudentRow[] {
  return rows
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points || b.streak - a.streak)
    .slice(0, count);
}

/** Sort students into houses at random, with house sizes differing by at most one. */
export function balancedHouses(
  names: readonly string[],
  houses: readonly House[],
  rng: Rng = Math.random,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (houses.length === 0) return out;
  shuffle(names, rng).forEach((name, i) => (out[name] = houses[i % houses.length].id));
  return out;
}

export const quizSource = (activityId: string) => `quiz:${activityId}`;

/**
 * The students on the class list who answered a finished quiz question correctly. Names typed
 * on phones are matched loosely ("  priya " is Priya). Polls, exit tickets and questions without
 * an answer key give nothing.
 */
export function quizWinners(record: ActivityRecord, names: readonly string[]): string[] {
  const byName = new Map(names.map((n) => [normalizeText(n), n]));
  const winners = new Set<string>();
  for (const answer of Object.values(record.answers)) {
    if (isCorrect(record.activity.kind, record.key, answer) !== true) continue;
    const student = byName.get(normalizeText(answer.name));
    if (student) winners.add(student);
  }
  return names.filter((n) => winners.has(n));
}
