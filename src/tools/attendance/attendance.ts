/**
 * Attendance from the answer cards: students hold up their card and each card read marks that
 * student present. Days are kept on this device (no network) and give a monthly register.
 */

export interface AttendanceDay {
  /** Local date, YYYY-MM-DD */
  date: string;
  /** Card numbers of the students who were there */
  present: number[];
  /** Students in the class that day */
  total: number;
  /** Names on the cards that day (index = card number − 1), if named cards were printed */
  names: string[];
}

const KEY = 'boardx.attendance';
/** A school year and a bit */
const MAX_DAYS = 400;

const pad = (n: number) => String(n).padStart(2, '0');

/** The local date as YYYY-MM-DD */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function valid(d: unknown): d is AttendanceDay {
  const day = d as AttendanceDay;
  return (
    typeof day?.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day.date) &&
    Array.isArray(day.present) &&
    day.present.every((n) => Number.isInteger(n) && n > 0) &&
    Number.isInteger(day.total) &&
    Array.isArray(day.names)
  );
}

export function loadDays(): AttendanceDay[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter(valid) : [];
  } catch {
    return [];
  }
}

/** Save a day (replacing that date's earlier save); keeps the most recent days. */
export function saveDay(day: AttendanceDay): AttendanceDay[] {
  const clean: AttendanceDay = { ...day, present: [...new Set(day.present)].sort((a, b) => a - b) };
  const days = [...loadDays().filter((d) => d.date !== day.date), clean]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_DAYS);
  try {
    localStorage.setItem(KEY, JSON.stringify(days));
  } catch {
    // Storage full: the register download still has this day
  }
  return days;
}

export function savedDay(date: string): AttendanceDay | undefined {
  return loadDays().find((d) => d.date === date);
}

export interface RegisterLabels {
  card: string;
  student: string;
  present: string;
  absent: string;
  days: string;
  total: string;
}

function cell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * The register for one month (YYYY-MM): a row per student, a column per day taught (P or A),
 * how many days each was there, and a last row with how many were there each day.
 */
export function registerCsv(
  days: readonly AttendanceDay[],
  month: string,
  labels: RegisterLabels,
): string {
  const inMonth = days.filter((d) => d.date.startsWith(month));
  const students = Math.max(
    0,
    ...inMonth.map((d) => d.total),
    ...inMonth.flatMap((d) => d.present),
  );
  // The latest names win (a card may have been reprinted with a new name)
  const name = (id: number) =>
    [...inMonth].reverse().find((d) => d.names[id - 1])?.names[id - 1] ?? '';
  const rows: (string | number)[][] = [
    [labels.card, labels.student, ...inMonth.map((d) => d.date.slice(8)), labels.days],
  ];
  for (let id = 1; id <= students; id++) {
    const marks = inMonth.map((d) => (d.present.includes(id) ? labels.present : labels.absent));
    rows.push([id, name(id), ...marks, marks.filter((m) => m === labels.present).length]);
  }
  rows.push([labels.total, '', ...inMonth.map((d) => d.present.length), '']);
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
