import type { Point } from './followPosition';

/** How the teacher left the toolbar: where it is, whether it is minimized or follows the hand. */
export interface ToolbarPrefs {
  /** Move next to the hand after each stroke (off: it stays where it was put) */
  follow: boolean;
  minimized: boolean;
  /** Where it was dragged to; none: the middle of the left edge */
  pos: Point | null;
}

export const TOOLBAR_KEY = 'boardx.toolbar';
const DEFAULTS: ToolbarPrefs = {
  follow: false,
  minimized: false,
  pos: null,
};

const isPoint = (p: unknown): p is Point =>
  !!p &&
  typeof p === 'object' &&
  Number.isFinite((p as Point).x) &&
  Number.isFinite((p as Point).y);

export function loadToolbarPrefs(): ToolbarPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(TOOLBAR_KEY) ?? '{}') as Partial<ToolbarPrefs>;
    return {
      follow: raw.follow === true,
      minimized: raw.minimized === true,
      pos: isPoint(raw.pos) ? { x: raw.pos.x, y: raw.pos.y } : null,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveToolbarPrefs(patch: Partial<ToolbarPrefs>): void {
  try {
    localStorage.setItem(TOOLBAR_KEY, JSON.stringify({ ...loadToolbarPrefs(), ...patch }));
  } catch {
    // Not remembered: the toolbar still works for this session.
  }
}
