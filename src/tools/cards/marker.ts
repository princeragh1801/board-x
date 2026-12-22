import { CARD_CODES } from './codes';

/**
 * The answer-card marker: a 7×7 grid of cells. The outer ring is black; the inner 5×5 cells carry
 * the card's code. Bit (r, c) of a code is bit r * 5 + c, 1 = black. Row 0 is the card's A edge.
 *
 * The answer is the edge held at the top: A top, B right, C bottom, D left (clockwise).
 */
export const GRID = 7;
export const BITS = 5;
export const MAX_CARDS = CARD_CODES.length;
/** Bits that may be misread and still decode (the codebook distance is 8). */
export const MAX_ERRORS = 2;

export type Answer = 0 | 1 | 2 | 3;
export const ANSWER_LETTERS = 'ABCD';

/** The 7×7 cells of card `id` (1-based) as rows of booleans, true = black. */
export function markerCells(id: number): boolean[][] {
  const code = CARD_CODES[id - 1];
  if (code === undefined) throw new Error(`No card ${id}`);
  return Array.from({ length: GRID }, (_, r) =>
    Array.from({ length: GRID }, (_, c) => {
      if (r === 0 || c === 0 || r === GRID - 1 || c === GRID - 1) return true;
      return ((code >> ((r - 1) * BITS + (c - 1))) & 1) === 1;
    }),
  );
}

/** Turn a 5×5 code a quarter turn clockwise. */
export function rotateCode(code: number): number {
  let out = 0;
  for (let r = 0; r < BITS; r++) {
    for (let c = 0; c < BITS; c++) {
      const bit = (code >> ((BITS - 1 - c) * BITS + r)) & 1;
      out |= bit << (r * BITS + c);
    }
  }
  return out;
}

function popcount(x: number): number {
  let n = 0;
  while (x) {
    x &= x - 1;
    n++;
  }
  return n;
}

export interface Decoded {
  id: number;
  /** Quarter turns clockwise that bring the read pattern back to the card's own orientation */
  turns: number;
  errors: number;
}

/**
 * Which card a read 5×5 pattern is, allowing a couple of misread cells. `bits` is in reading
 * order (row 0 = the top row as sampled). Returns null if nothing is close enough.
 */
export function decodeBits(bits: number): Decoded | null {
  let best: Decoded | null = null;
  let pattern = bits;
  for (let turns = 0; turns < 4; turns++) {
    for (let i = 0; i < CARD_CODES.length; i++) {
      const errors = popcount(pattern ^ CARD_CODES[i]);
      if (errors <= MAX_ERRORS && (!best || errors < best.errors)) {
        best = { id: i + 1, turns, errors };
      }
    }
    pattern = rotateCode(pattern);
  }
  return best;
}
