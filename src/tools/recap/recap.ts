/**
 * Class recap for parents: one message for the class's parent group (WhatsApp or any chat) with
 * what was taught, homework, the lesson recording, attendance and the quiz score. Pure logic.
 */
import { isCorrect, isGraded, validAnswer, type ActivityRecord } from '../quiz/model';

export interface RecapFacts {
  className: string;
  /** Already formatted for the reader's language */
  date: string;
  topics: readonly string[];
  homework: string;
  replayLink?: string;
  attendance?: { present: number; total: number };
  quiz?: { percent: number; questions: number };
}

/** Texts for the message, already translated (placeholders filled by the caller) */
export interface RecapLabels {
  heading: (className: string, date: string) => string;
  topics: string;
  homework: string;
  replay: string;
  attendance: (present: number, total: number) => string;
  quiz: (percent: number, questions: number) => string;
}

/** The message. *Bold* is WhatsApp's own formatting and reads fine elsewhere too. */
export function recapMessage(facts: RecapFacts, labels: RecapLabels): string {
  const parts: string[] = [`*${labels.heading(facts.className.trim(), facts.date)}*`];
  const topics = facts.topics.map((t) => t.trim()).filter(Boolean);
  if (topics.length) parts.push(`${labels.topics}\n${topics.map((t) => `• ${t}`).join('\n')}`);
  if (facts.homework.trim()) parts.push(`${labels.homework}\n${facts.homework.trim()}`);
  if (facts.replayLink) parts.push(`${labels.replay}\n${facts.replayLink}`);
  const extra: string[] = [];
  if (facts.attendance)
    extra.push(labels.attendance(facts.attendance.present, facts.attendance.total));
  if (facts.quiz) extra.push(labels.quiz(facts.quiz.percent, facts.quiz.questions));
  if (extra.length) parts.push(extra.join('\n'));
  return parts.join('\n\n');
}

/** How the class did on today's graded questions: share of answers that were right. */
export function quizScore(
  records: readonly ActivityRecord[],
  from: number,
  to: number,
): { percent: number; questions: number } | null {
  let answers = 0;
  let right = 0;
  let questions = 0;
  for (const r of records) {
    if (r.endedAt < from || r.endedAt >= to || !isGraded(r.activity.kind) || r.key === undefined)
      continue;
    const valid = Object.values(r.answers).filter((a) => validAnswer(r.activity, a));
    if (!valid.length) continue;
    questions++;
    answers += valid.length;
    right += valid.filter((a) => isCorrect(r.activity.kind, r.key, a)).length;
  }
  return questions ? { percent: Math.round((right / answers) * 100), questions } : null;
}

/**
 * Topics from the board: each page's first line of text (its heading), in page order, without
 * repeats or long sentences.
 */
export function boardTopics(pages: readonly (readonly string[])[], max = 6): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const texts of pages) {
    const first = texts[0]?.split('\n')[0].trim();
    if (!first || first.length > 80 || /^[•\d]/.test(first)) continue;
    // "(continued)" pages repeat their heading
    const key = first.toLowerCase().replace(/\s*\(.*\)$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(first);
    if (out.length >= max) break;
  }
  return out;
}

/** A link that opens WhatsApp (app or web) with the message ready to send to a group. */
export function whatsAppLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

const CLASS_KEY = 'boardx.recap.class';
const REPLAY_KEY = 'boardx.recap.replay';

/** The class name the teacher typed last time (one panel is usually one class). */
export function savedClassName(): string {
  try {
    return localStorage.getItem(CLASS_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveClassName(name: string): void {
  try {
    localStorage.setItem(CLASS_KEY, name.trim());
  } catch {
    // Private mode: the name is typed again next time.
  }
}

/** Remember a lesson recording shared today, so the recap can offer its link. */
export function rememberReplayLink(link: string, date: string): void {
  try {
    localStorage.setItem(REPLAY_KEY, JSON.stringify({ link, date }));
  } catch {
    // Not kept: the teacher can paste the link.
  }
}

/** The recording link shared on this date, if any. */
export function replayLinkFor(date: string): string {
  try {
    const v = JSON.parse(localStorage.getItem(REPLAY_KEY) ?? 'null') as {
      link?: unknown;
      date?: unknown;
    } | null;
    return v && v.date === date && typeof v.link === 'string' ? v.link : '';
  } catch {
    return '';
  }
}

/** A QR code a phone can still read from across a panel; longer messages are copied instead. */
export const MAX_QR_LINK = 1200;
