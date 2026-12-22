import type { Rect, RoleItem, SceneItem } from '../../canvas/types';

/** Sticky notes: square, pastel, dark text, readable from the back of a meeting room. */
export const STICKY_ROLE = 'sticky';
export const VOTE_ROLE = 'vote';
export const STICKY_SIZE = 200;
export const STICKY_COLORS = ['#ffec99', '#ffc9c9', '#b2f2bb', '#a5d8ff', '#e5dbff'] as const;
const STICKY_TEXT = '#1b1f24';

/** Where the next note goes: a loose grid filling the visible area from its top-left. */
export function stickyPosition(index: number, view: Rect): { x: number; y: number } {
  const gap = 24;
  const step = STICKY_SIZE + gap;
  const cols = Math.max(1, Math.floor((view.width - gap) / step));
  const rows = Math.max(1, Math.floor((view.height - gap) / step));
  const n = index % (cols * rows);
  // Each full screen of notes is shifted a little, so new notes never hide old ones exactly
  const layer = Math.floor(index / (cols * rows));
  return {
    x: view.x + gap + (n % cols) * step + layer * 16,
    y: view.y + gap + Math.floor(n / cols) * step + layer * 16,
  };
}

export function stickyItem(
  text: string,
  color: string,
  at: { x: number; y: number },
  size = STICKY_SIZE,
): SceneItem {
  const base = text.length > 60 ? 20 : text.length > 24 ? 24 : 30;
  return {
    kind: 'rect',
    rect: { x: at.x, y: at.y, width: size, height: size },
    backgroundColor: color,
    strokeColor: color,
    label: text,
    labelColor: STICKY_TEXT,
    labelSize: Math.round((base * size) / STICKY_SIZE),
    role: STICKY_ROLE,
  };
}

/** Smallest note that is still readable from the back of the room */
export const MIN_STICKY_SIZE = 140;

export interface StickySlot {
  x: number;
  y: number;
  size: number;
}

/** The writable part of a template zone: below its heading or banner. */
export function zoneInner(zone: Rect): Rect {
  const top = Math.min(zone.height * 0.16, 110);
  return { x: zone.x, y: zone.y + top, width: zone.width, height: zone.height - top };
}

function gridSlots(area: Rect, size: number, gap: number, margin: number): StickySlot[] {
  const step = size + gap;
  const cols = Math.floor((area.width - 2 * margin + gap) / step);
  const rows = Math.floor((area.height - 2 * margin + gap) / step);
  const slots: StickySlot[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      slots.push({ x: area.x + margin + c * step, y: area.y + margin + r * step, size });
  return slots;
}

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/**
 * Where the next note goes: into the template zones in reading order (the "To do" column first,
 * the "Strengths" box first), skipping zones too small for a readable note, then across the free
 * part of the screen, never on top of a note that is already there. When everything is full, notes stack with a small shift.
 */
export function nextStickySlot(
  notes: readonly Rect[],
  zones: readonly Rect[],
  free: Rect,
): StickySlot {
  const candidates: StickySlot[] = [];
  const ordered = [...zones].sort((a, b) => (Math.abs(a.y - b.y) > 1 ? a.y - b.y : a.x - b.x));
  for (const z of ordered) {
    const inner = zoneInner(z);
    const w = inner.width - 24;
    const h = inner.height - 24;
    // Tall zones (a Kanban column) take two notes one above the other, a little smaller if needed
    const twoHigh = (h - 12) / 2;
    const size = Math.floor(Math.min(STICKY_SIZE, w, twoHigh >= MIN_STICKY_SIZE ? twoHigh : h));
    if (size < MIN_STICKY_SIZE) continue;
    candidates.push(...gridSlots(inner, size, 12, 12));
  }
  candidates.push(...gridSlots(free, STICKY_SIZE, 24, 24));
  const freeSlot = candidates.find(
    (c) => !notes.some((n) => overlap(n, { x: c.x, y: c.y, width: c.size, height: c.size })),
  );
  if (freeSlot) return freeSlot;
  const at = stickyPosition(notes.length, free);
  return { ...at, size: STICKY_SIZE };
}

export const DOT_SIZE = 28;
export const DOT_COLOR = '#e03131';

export function dotItem(at: { x: number; y: number }): SceneItem {
  return {
    kind: 'ellipse',
    rect: { x: at.x - DOT_SIZE / 2, y: at.y - DOT_SIZE / 2, width: DOT_SIZE, height: DOT_SIZE },
    color: DOT_COLOR,
    role: VOTE_ROLE,
  };
}

const inside = (r: Rect, p: { x: number; y: number }) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** The topmost note under a board point, if any. */
export function noteAt(notes: readonly RoleItem[], p: { x: number; y: number }): RoleItem | null {
  for (let i = notes.length - 1; i >= 0; i--) if (inside(notes[i].rect, p)) return notes[i];
  return null;
}

/**
 * Votes per note, most first: a dot counts for the topmost note under its centre (so moving a
 * note before counting is fine as long as its dots move with it). Notes without votes are left out.
 */
export function tallyVotes(
  notes: readonly RoleItem[],
  dots: readonly RoleItem[],
): { note: RoleItem; votes: number }[] {
  const counts = new Map<string, number>();
  for (const d of dots) {
    const n = noteAt(notes, { x: d.rect.x + d.rect.width / 2, y: d.rect.y + d.rect.height / 2 });
    if (n) counts.set(n.id, (counts.get(n.id) ?? 0) + 1);
  }
  return notes
    .filter((n) => counts.has(n.id))
    .map((note) => ({ note, votes: counts.get(note.id)! }))
    .sort((a, b) => b.votes - a.votes);
}
