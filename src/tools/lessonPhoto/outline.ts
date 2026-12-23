/**
 * Lesson from a textbook photo, offline version: turns the lines read from a printed page into a
 * lesson outline (title, sections with key points, fill-in-the-blank questions). Pure logic, no AI:
 * headings are found by size, numbering and capitals; questions come from definition sentences.
 */

/** One line of printed text as the reader found it (image pixels) */
export interface OcrLine {
  text: string;
  top: number;
  height: number;
  /** Lines with the same number belong to the same paragraph */
  paragraph: number;
  /** 0–100 */
  confidence: number;
}

export interface LessonSection {
  /** null when the page had no heading here */
  heading: string | null;
  points: string[];
}

export interface ClozeQuestion {
  /** The sentence with the answer blanked out */
  question: string;
  answer: string;
}

export interface LessonOutline {
  title: string;
  sections: LessonSection[];
  questions: ClozeQuestion[];
  /** How sure the reader was overall, 0–100 */
  confidence: number;
  words: number;
}

export const BLANK = '______';
const MIN_CONFIDENCE = 35;
const MAX_QUESTIONS = 5;
/** Without headings, body text is cut into sections of this many sentences */
const POINTS_PER_PART = 4;

const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Tidy one line: single spaces, no stray marks at the ends. */
export function cleanLine(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\s|•·*‣◦-]+(?=\S)/u, '')
    .replace(/[\s|]+$/u, '')
    .trim();
}

const HEADING_WORDS =
  /^(chapter|unit|lesson|activity|exercise|summary|what you have learnt|अध्याय|पाठ|इकाई|क्रियाकलाप|अभ्यास|सारांश)(?=[\s\d:.]|$)/iu;
const NUMBERED = /^(\d+(\.\d+)*\.?|[IVX]+\.|[A-Z]\.)\s+\S/u;

/** Is this line a heading? Big text, numbering ("1.2 Photosynthesis"), capitals or a keyword. */
export function isHeading(line: Pick<OcrLine, 'text' | 'height'>, bodyHeight: number): boolean {
  const text = line.text;
  if (wordCount(text) > 10 || text.length > 70) return false;
  // Sentences end like sentences; headings don't
  if (/[.,;।]$/u.test(text) && !/^\d+(\.\d+)*\.$/.test(text)) return false;
  const big = bodyHeight > 0 && line.height >= bodyHeight * 1.3;
  const latin = text.replace(/[^A-Za-z]/g, '');
  const caps = latin.length >= 4 && latin === latin.toUpperCase();
  return big || NUMBERED.test(text) || caps || HEADING_WORDS.test(text);
}

const ABBREVIATION = /(\b(e\.g|i\.e|etc|fig|figs|dr|mr|mrs|ms|no|vs|approx|viz)|\b\p{L})\.$/iu;

/** Split a paragraph into sentences (., ?, ! and the Devanagari danda), keeping "e.g." whole. */
export function sentences(paragraph: string): string[] {
  const parts = paragraph.split(/(?<=[.?!।])\s+/u);
  const out: string[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last && ABBREVIATION.test(last)) out[out.length - 1] = `${last} ${part}`;
    else out.push(part);
  }
  return out.map((s) => s.trim()).filter((s) => letters(s) >= 3);
}

/** Join wrapped lines of one paragraph, mending words broken with a hyphen. */
export function joinLines(lines: readonly string[]): string {
  let text = '';
  for (const line of lines) {
    if (!text) text = line;
    else if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line)) text = text.slice(0, -1) + line;
    else text = `${text} ${line}`;
  }
  return text;
}

const PRONOUN =
  /^(it|this|that|these|those|they|there|he|she|we|you|i|which|what|who|here|one|each|such)$/i;
const tidyAnswer = (s: string) => s.replace(/^["'“‘(]+|["'”’),:;]+$/gu, '').trim();
const okAnswer = (s: string) => letters(s) >= 2 && wordCount(s) <= 4;

/** A fill-in-the-blank question from a definition sentence, or null. */
export function clozeFrom(sentence: string): ClozeQuestion | null {
  const s = sentence.trim();
  if (s.length > 220 || s.includes(BLANK)) return null;

  // "The green pigment is called chlorophyll."
  let m = s.match(
    /^(.+?\b(?:is|are|was|were)\s+(?:called|known\s+as|termed|named)\s+(?:(?:an?|the)\s+)?)(.+?)\s*([.!?])?$/i,
  );
  if (m) {
    const answer = tidyAnswer(m[2]);
    if (okAnswer(answer)) return { question: `${m[1]}${BLANK}${m[3] ?? '.'}`, answer };
  }

  // "Photosynthesis is the process by which…"
  m = s.match(/^((?:the|an?)\s+)?([^,;:()]{2,40}?)\s+(is|are)\s+((?:the|an?|one)\s+.{10,})$/i);
  if (m) {
    const answer = tidyAnswer(m[2]);
    const first = answer.split(/\s+/)[0];
    if (okAnswer(answer) && !PRONOUN.test(first) && wordCount(answer) <= 3) {
      const article = m[1] ? m[1].replace(/^./, (c) => c.toUpperCase()) : '';
      return { question: `${article}${BLANK} ${m[3]} ${m[4]}`, answer };
    }
  }

  // Hindi: "हरे पौधों द्वारा भोजन बनाने की प्रक्रिया को प्रकाश संश्लेषण कहते हैं।"
  m = s.match(/^(.+?\s+को)\s+(.{1,40}?)\s+(कहते\s+हैं|कहा\s+जाता\s+है)\s*[।.]?$/u);
  if (m) {
    const answer = tidyAnswer(m[2]);
    if (okAnswer(answer)) return { question: `${m[1]} ${BLANK} ${m[3]}।`, answer };
  }

  // Hindi: "… प्रक्रिया प्रकाश संश्लेषण कहलाती है।"
  m = s.match(/^(.{2,}?)\s+(\S+(?:\s+\S+)?)\s+(कहलाता|कहलाती|कहलाते)\s+(है|हैं)\s*[।.]?$/u);
  if (m) {
    const answer = tidyAnswer(m[2]);
    if (okAnswer(answer)) return { question: `${m[1]} ${BLANK} ${m[3]} ${m[4]}।`, answer };
  }
  return null;
}

/** Up to five questions, in page order, each with a different answer. */
export function clozeQuestions(all: readonly string[], max = MAX_QUESTIONS): ClozeQuestion[] {
  const out: ClozeQuestion[] = [];
  const seen = new Set<string>();
  for (const s of all) {
    const q = clozeFrom(s);
    if (!q || seen.has(q.answer.toLowerCase())) continue;
    seen.add(q.answer.toLowerCase());
    out.push(q);
    if (out.length >= max) break;
  }
  return out;
}

/** Build the lesson outline from the lines of one or more pages, in reading order. */
export function buildOutline(input: readonly OcrLine[]): LessonOutline {
  const lines = input
    .map((l) => ({ ...l, text: cleanLine(l.text) }))
    .filter((l) => l.confidence >= MIN_CONFIDENCE && letters(l.text) >= 2);
  const body = median(lines.map((l) => l.height));
  // Per paragraph: its first line and its longest line
  const paras = new Map<number, { first: OcrLine; longest: number }>();
  for (const l of lines) {
    const p = paras.get(l.paragraph);
    if (!p) paras.set(l.paragraph, { first: l, longest: l.text.length });
    else p.longest = Math.max(p.longest, l.text.length);
  }
  // Bold headings are often hardly bigger than the text: a short line that doesn't end like a
  // sentence counts too when it is a paragraph on its own, or the reader joined it to the text
  // under it (a paragraph's first line otherwise runs the full width)
  const plainHeading = (l: OcrLine) => {
    const p = paras.get(l.paragraph)!;
    return (
      p.first === l &&
      wordCount(l.text) <= 6 &&
      letters(l.text) >= 3 &&
      !/[.,;:।?!]$/u.test(l.text) &&
      (p.longest === l.text.length || l.text.length <= p.longest * 0.5)
    );
  };

  let title = '';
  const sections: LessonSection[] = [];
  let section: LessonSection | null = null;
  let para: string[] = [];
  let paraId: number | null = null;
  let seenBody = false;

  const flush = () => {
    if (!para.length) return;
    if (!section) {
      section = { heading: null, points: [] };
      sections.push(section);
    }
    section.points.push(...sentences(joinLines(para)));
    para = [];
    seenBody = true;
  };

  let prevHeading: OcrLine | null = null;
  for (const line of lines) {
    if (isHeading(line, body) || plainHeading(line)) {
      flush();
      // A numbered heading ("6.1 …") or a clearly smaller one starts its own section, even right
      // after another heading
      const continues =
        prevHeading &&
        (prevHeading.paragraph === line.paragraph ||
          (!NUMBERED.test(line.text) && line.height >= prevHeading.height * 0.8));
      if (prevHeading && continues) {
        // Headings in a row are one heading (wrapped, or "Chapter 6" + "Life Processes")
        const sep = prevHeading.paragraph === line.paragraph ? ' ' : ' · ';
        const open = section as LessonSection | null;
        if (open?.heading && !open.points.length) open.heading += `${sep}${line.text}`;
        else title += `${sep}${line.text}`;
      } else if (!seenBody && !title && !sections.length) {
        title = line.text;
      } else {
        section = { heading: line.text, points: [] };
        sections.push(section);
      }
      prevHeading = line;
      paraId = null;
      continue;
    }
    prevHeading = null;
    if (paraId !== null && line.paragraph !== paraId) flush();
    paraId = line.paragraph;
    para.push(line.text);
  }
  flush();

  // No headings at all: cut the text into parts so no page is a wall of text
  const kept = sections.filter((s) => s.heading || s.points.length);
  const split: LessonSection[] = [];
  for (const s of kept) {
    if (s.heading || s.points.length <= POINTS_PER_PART + 1) split.push(s);
    else {
      for (let i = 0; i < s.points.length; i += POINTS_PER_PART) {
        split.push({ heading: null, points: s.points.slice(i, i + POINTS_PER_PART) });
      }
    }
  }

  const chars = lines.reduce((n, l) => n + l.text.length, 0);
  const confidence = chars
    ? Math.round(lines.reduce((n, l) => n + l.confidence * l.text.length, 0) / chars)
    : 0;
  return {
    title,
    sections: split,
    questions: clozeQuestions(split.flatMap((s) => s.points)),
    confidence,
    words: lines.reduce((n, l) => n + wordCount(l.text), 0),
  };
}
