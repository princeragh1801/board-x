import type { MessageKey } from '../../i18n';
import type { BoardStore } from '../../storage/BoardStore';

export interface BoardColor {
  color: string;
  label: MessageKey;
}

export const DEFAULT_BOARD_COLOR = '#ffffff';

/** Calm colours that keep ink readable from the back of the room; two dark chalkboards. */
export const BOARD_COLORS: readonly BoardColor[] = [
  { color: DEFAULT_BOARD_COLOR, label: 'boardColor.white' },
  { color: '#fdf6e3', label: 'boardColor.cream' },
  { color: '#e7f5ff', label: 'boardColor.blue' },
  { color: '#ebfbee', label: 'boardColor.green' },
  { color: '#f1f3f5', label: 'boardColor.grey' },
  { color: '#1f3d2b', label: 'boardColor.chalkboard' },
  { color: '#212529', label: 'boardColor.blackboard' },
];

/** Relative luminance below the middle: light ink reads better on it */
export function isDarkColor(hex: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l < 0.18;
}

/**
 * The board's colour lives in the board itself (its meta map), so students following a live board
 * see the same colour as the teacher.
 */
export function boardBackground(store: BoardStore): string {
  const c = store.meta.get('background');
  return typeof c === 'string' && BOARD_COLORS.some((b) => b.color === c) ? c : DEFAULT_BOARD_COLOR;
}

export function setBoardBackground(store: BoardStore, color: string): void {
  if (!BOARD_COLORS.some((b) => b.color === color) || boardBackground(store) === color) return;
  store.meta.set('background', color);
}

/** Call `cb` when the board's colour changes (here or from a live board). */
export function onBoardBackground(store: BoardStore, cb: (color: string) => void): () => void {
  const listener = () => cb(boardBackground(store));
  store.meta.observe(listener);
  return () => store.meta.unobserve(listener);
}
