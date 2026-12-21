/** A pausable clock, pure and time-injected so timers and stopwatches are easy to test. */
export interface Clock {
  /** When the clock was last started, or null when paused */
  startedAt: number | null;
  /** Time counted before the last start */
  banked: number;
}

export const stoppedClock: Clock = { startedAt: null, banked: 0 };

export function isRunning(c: Clock): boolean {
  return c.startedAt !== null;
}

export function elapsed(c: Clock, now: number): number {
  return c.banked + (c.startedAt === null ? 0 : Math.max(0, now - c.startedAt));
}

export function start(c: Clock, now: number): Clock {
  return c.startedAt === null ? { startedAt: now, banked: c.banked } : c;
}

export function pause(c: Clock, now: number): Clock {
  return c.startedAt === null ? c : { startedAt: null, banked: elapsed(c, now) };
}

/** Time left on a countdown of `duration` ms (never negative). */
export function remaining(duration: number, c: Clock, now: number): number {
  return Math.max(0, duration - elapsed(c, now));
}

/** 75_000 → "1:15"; 3_725_000 → "1:02:05"; with tenths, 1_250 → "0:01.2". */
export function formatDuration(ms: number, opts: { tenths?: boolean; roundUp?: boolean } = {}) {
  const t = Math.max(0, ms);
  const totalSeconds = opts.roundUp ? Math.ceil(t / 1000) : Math.floor(t / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, '0');
  let out = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  if (opts.tenths) out += `.${Math.floor((t % 1000) / 100)}`;
  return out;
}
