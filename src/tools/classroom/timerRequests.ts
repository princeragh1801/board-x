import { useSyncExternalStore } from 'react';

/** A request to start the timer for some time, e.g. from a voice command ("5 minute timer"). */
export interface TimerRequest {
  ms: number;
  at: number;
}

let current: TimerRequest | null = null;
const listeners = new Set<() => void>();

export function requestTimer(ms: number, at = Date.now()): void {
  current = { ms, at };
  listeners.forEach((l) => l());
}

/** The timer took the request: forget it, so reopening the timer doesn't start it again. */
export function clearTimerRequest(): void {
  if (!current) return;
  current = null;
  listeners.forEach((l) => l());
}

export function useTimerRequest(): TimerRequest | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}
