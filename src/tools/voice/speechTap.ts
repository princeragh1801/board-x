/**
 * Browsers let only one speech recogniser listen at a time. While voice commands are on, they
 * own it and pass on every phrase they hear here, so a lesson being recorded still gets its
 * transcript; the rest of the time the recording listens itself.
 */

type Listener = () => void;
let active = false;
const activeListeners = new Set<Listener>();
const heardListeners = new Set<(text: string) => void>();

/** Voice commands started (true) or stopped (false) listening */
export function setVoiceCommandsListening(on: boolean): void {
  if (active === on) return;
  active = on;
  activeListeners.forEach((l) => l());
}

export function voiceCommandsListening(): boolean {
  return active;
}

export function onVoiceCommandsListening(cb: Listener): () => void {
  activeListeners.add(cb);
  return () => activeListeners.delete(cb);
}

/** A phrase voice commands heard (best guess) */
export function shareHeard(text: string): void {
  heardListeners.forEach((l) => l(text));
}

export function onHeard(cb: (text: string) => void): () => void {
  heardListeners.add(cb);
  return () => heardListeners.delete(cb);
}
