import type { Point } from './followPosition';

/** How the teacher left the toolbar: where it is, whether it is minimized or follows the hand. */
export interface ToolbarPrefs {
  /** Move next to the hand after each stroke (off: it stays where it was put) */
  follow: boolean;
  minimized: boolean;
  /** Where it was dragged to; none: the top centre */
  pos: Point | null;
  /** The options panel folded to its title; none: open, except on a narrow (phone) screen */
  optionsCollapsed: boolean | null;
}

export const TOOLBAR_KEY = 'boardx.toolbar';
/**
 * The toolbar is one row since layout 2. A place saved for the old column toolbar is not used:
 * it starts at the top centre once.
 */
const LAYOUT = 2;
const DEFAULTS: ToolbarPrefs = {
  follow: false,
  minimized: false,
  pos: null,
  optionsCollapsed: null,
};

const isPoint = (p: unknown): p is Point =>
  !!p &&
  typeof p === 'object' &&
  Number.isFinite((p as Point).x) &&
  Number.isFinite((p as Point).y);

export function loadToolbarPrefs(): ToolbarPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(TOOLBAR_KEY) ?? '{}') as Partial<ToolbarPrefs> & {
      layout?: number;
    };
    return {
      follow: raw.follow === true,
      minimized: raw.minimized === true,
      pos: raw.layout === LAYOUT && isPoint(raw.pos) ? { x: raw.pos.x, y: raw.pos.y } : null,
      optionsCollapsed: typeof raw.optionsCollapsed === 'boolean' ? raw.optionsCollapsed : null,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveToolbarPrefs(patch: Partial<ToolbarPrefs>): void {
  try {
    localStorage.setItem(
      TOOLBAR_KEY,
      JSON.stringify({ ...loadToolbarPrefs(), ...patch, layout: LAYOUT }),
    );
  } catch {
    // Not remembered: the toolbar still works for this session.
  }
}
