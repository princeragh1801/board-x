/** Random helpers for classroom tools. Every function takes an `rng` so tests are repeatable. */
export type Rng = () => number;

export function randomInt(n: number, rng: Rng = Math.random): number {
  return Math.min(n - 1, Math.floor(rng() * n));
}

/** Fisher–Yates shuffle; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function rollDice(count: number, rng: Rng = Math.random): number[] {
  return Array.from({ length: count }, () => randomInt(6, rng) + 1);
}

export type GroupMode = 'count' | 'size';

/**
 * Split names into groups, either a fixed number of groups or groups of about `value` people.
 * Group sizes differ by at most one; leftovers are spread over the first groups.
 */
export function makeGroups(
  names: readonly string[],
  mode: GroupMode,
  value: number,
  rng: Rng = Math.random,
): string[][] {
  if (names.length === 0) return [];
  const v = Math.max(1, Math.floor(value));
  const count = Math.min(
    names.length,
    mode === 'count' ? v : Math.max(1, Math.round(names.length / v)),
  );
  const groups: string[][] = Array.from({ length: count }, () => []);
  shuffle(names, rng).forEach((name, i) => groups[i % count].push(name));
  return groups;
}

/**
 * Pick a name nobody has had yet this round. `picked` holds indices already chosen; when everyone
 * has had a turn a new round starts. Returns the chosen index and the updated round.
 */
export function pickName(
  count: number,
  picked: readonly number[],
  rng: Rng = Math.random,
): { index: number; picked: number[] } | null {
  if (count === 0) return null;
  const done = new Set(picked.filter((i) => i < count));
  const round = done.size >= count ? [] : [...done];
  const left = Array.from({ length: count }, (_, i) => i).filter((i) => !round.includes(i));
  const index = left[randomInt(left.length, rng)];
  return { index, picked: [...round, index] };
}

/**
 * Where a wheel with `segments` equal slices must stop so the pointer at the top lands on slice
 * `index` (slice 0 starts at the top, going clockwise). Always spins forward at least `turns`.
 */
export function spinRotation(current: number, segments: number, index: number, turns = 5): number {
  const slice = 360 / segments;
  const target = (360 - (index + 0.5) * slice) % 360;
  const base = current - (((current % 360) + 360) % 360);
  let next = base + turns * 360 + target;
  if (next - current < turns * 360) next += 360;
  return next;
}

/** Which slice is under the top pointer for a given rotation. */
export function sliceAt(rotation: number, segments: number): number {
  const slice = 360 / segments;
  const r = (((360 - rotation) % 360) + 360) % 360;
  return Math.floor(r / slice) % segments;
}
