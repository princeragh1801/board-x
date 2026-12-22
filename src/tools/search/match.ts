/**
 * Finding a phrase in what was said or written. Speech and handwriting recognition make small
 * mistakes ("photosynthesls"), so a phrase also matches when each word is off by a letter or two.
 */

/** Lower-case words of letters, marks (Indian scripts' vowel signs) and digits */
export function words(text: string): string[] {
  return text
    .normalize('NFC')
    .split(/\s+/)
    .map((w) => (w.toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join(''))
    .filter(Boolean);
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/** Letters a word may be off by and still match */
const tolerance = (w: string) => ([...w].length >= 8 ? 2 : [...w].length >= 4 ? 1 : 0);

export interface PhraseMatch {
  /** 2: the exact words (the last one may be the start of a word); 1: nearly the same words */
  score: 1 | 2;
  /** Word positions in the text (see `words`), end exclusive */
  start: number;
  end: number;
}

/** Where the phrase is in the text, if it is there. */
export function findPhrase(query: string, text: string): PhraseMatch | null {
  const q = words(query);
  if (!q.length) return null;
  const tw = words(text);
  const last = q.length - 1;
  let near: PhraseMatch | null = null;
  for (let i = 0; i + q.length <= tw.length; i++) {
    const exact = q.every((w, k) => (k === last ? tw[i + k].startsWith(w) : tw[i + k] === w));
    if (exact) return { score: 2, start: i, end: i + q.length };
    if (!near && q.every((w, k) => distance(w, tw[i + k]) <= tolerance(w))) {
      near = { score: 1, start: i, end: i + q.length };
    }
  }
  return near;
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

/** The words around a match, for showing in the results */
export function snippet(text: string, m: PhraseMatch, around = 6): Snippet {
  // Same word split as `words`, keeping the original spelling
  const raw = text
    .normalize('NFC')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{M}\p{N}]/u.test(w));
  const from = Math.max(0, m.start - around);
  const to = Math.min(raw.length, m.end + around);
  return {
    before: (from > 0 ? '… ' : '') + raw.slice(from, m.start).join(' '),
    match: raw.slice(m.start, m.end).join(' '),
    after: raw.slice(m.end, to).join(' ') + (to < raw.length ? ' …' : ''),
  };
}
