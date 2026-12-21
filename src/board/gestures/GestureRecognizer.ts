/**
 * Recognises board gestures from raw pointer samples. Pure logic (no DOM), so every gesture in the
 * spec's gesture table has a unit test. The DOM binding feeds it pointer events and acts on what
 * it emits.
 *
 *   Pen               write (engine default; emits penDown so fingers can hand back to the pen)
 *   One finger        select or move (after a pen has been seen; before that, fingers draw)
 *   Two fingers       pan or zoom (handled natively by the canvas engine)
 *   Palm or fist      erase (large contact area)
 *   Long press        context menu
 *   Three-finger swipe next or previous page
 *   Pen double-tap    toggle pen and highlighter
 */

export type PointerKind = 'pen' | 'touch' | 'mouse';

export interface PointerSample {
  id: number;
  kind: PointerKind;
  x: number;
  y: number;
  /** Contact size in CSS px (0 or 1 when the device doesn't report it) */
  width: number;
  height: number;
  /** Timestamp in ms */
  t: number;
}

export type GestureAction =
  | { type: 'penSeen' }
  | { type: 'penDown' }
  | { type: 'fingerDown' }
  | { type: 'palmStart'; x: number; y: number; radius: number }
  | { type: 'palmMove'; x: number; y: number; radius: number }
  | { type: 'palmEnd' }
  | { type: 'longPress'; x: number; y: number; pointerId: number }
  | { type: 'penDoubleTap' }
  | { type: 'swipe'; direction: 'next' | 'previous' };

export interface GestureOptions {
  /** Contact width/height (px) at or above which a touch counts as a palm or fist */
  palmSize: number;
  longPressMs: number;
  /** Movement (px) that cancels a long press or a tap */
  moveTolerance: number;
  doubleTapMs: number;
  doubleTapDistance: number;
  /** Max duration of a pen tap */
  tapMs: number;
  swipeDistance: number;
}

export const DEFAULT_GESTURE_OPTIONS: GestureOptions = {
  palmSize: 40,
  longPressMs: 600,
  moveTolerance: 10,
  doubleTapMs: 350,
  doubleTapDistance: 30,
  tapMs: 250,
  swipeDistance: 100,
};

interface Tracked {
  start: PointerSample;
  last: PointerSample;
  palm: boolean;
  blocked: boolean;
  longPressTimer?: ReturnType<typeof setTimeout>;
}

export interface Verdict {
  /** True if the canvas engine must not see this event */
  block: boolean;
}

const PASS: Verdict = { block: false };
const BLOCK: Verdict = { block: true };

export class GestureRecognizer {
  private pointers = new Map<number, Tracked>();
  private penSeen = false;
  private swipe: { ids: number[]; startX: number; startY: number } | null = null;
  private lastPenTap: { x: number; y: number; t: number } | null = null;
  private readonly opts: GestureOptions;

  constructor(
    private readonly emit: (a: GestureAction) => void,
    opts: Partial<GestureOptions> = {},
  ) {
    this.opts = { ...DEFAULT_GESTURE_OPTIONS, ...opts };
  }

  get hasSeenPen(): boolean {
    return this.penSeen;
  }

  private touches(): Tracked[] {
    return Array.from(this.pointers.values()).filter((p) => p.start.kind === 'touch');
  }

  private clearLongPress(p: Tracked | undefined) {
    if (p?.longPressTimer) clearTimeout(p.longPressTimer);
    if (p) p.longPressTimer = undefined;
  }

  private clearAllLongPresses() {
    this.pointers.forEach((p) => this.clearLongPress(p));
  }

  private startLongPress(p: Tracked) {
    p.longPressTimer = setTimeout(() => {
      p.longPressTimer = undefined;
      if (this.pointers.get(p.start.id) !== p || this.pointers.size !== 1) return;
      this.emit({ type: 'longPress', x: p.last.x, y: p.last.y, pointerId: p.start.id });
    }, this.opts.longPressMs);
  }

  private palmRadius(s: PointerSample) {
    return Math.max(30, (Math.max(s.width, s.height) / 2) * 1.5);
  }

  down(s: PointerSample): Verdict {
    const p: Tracked = { start: s, last: s, palm: false, blocked: false };
    this.pointers.set(s.id, p);

    if (s.kind === 'pen') {
      if (!this.penSeen) {
        this.penSeen = true;
        this.emit({ type: 'penSeen' });
      }
      this.emit({ type: 'penDown' });
      this.startLongPress(p);
      return PASS;
    }

    if (s.kind !== 'touch') return PASS;

    if (s.width >= this.opts.palmSize || s.height >= this.opts.palmSize) {
      p.palm = true;
      p.blocked = true;
      this.clearAllLongPresses();
      this.emit({ type: 'palmStart', x: s.x, y: s.y, radius: this.palmRadius(s) });
      return BLOCK;
    }

    const touches = this.touches().filter((t) => !t.palm);
    if (touches.length === 1) {
      if (this.penSeen) this.emit({ type: 'fingerDown' });
      this.startLongPress(p);
      return PASS;
    }
    this.clearAllLongPresses();
    if (touches.length === 3) {
      const c = centroid(touches.map((t) => t.last));
      this.swipe = { ids: touches.map((t) => t.start.id), startX: c.x, startY: c.y };
      p.blocked = true; // the canvas keeps the first two as a pinch; the third is ours
      return BLOCK;
    }
    if (touches.length > 3) {
      p.blocked = true;
      return BLOCK;
    }
    return PASS;
  }

  move(s: PointerSample): Verdict {
    const p = this.pointers.get(s.id);
    if (!p) return PASS;
    p.last = s;
    if (Math.hypot(s.x - p.start.x, s.y - p.start.y) > this.opts.moveTolerance) {
      this.clearLongPress(p);
    }
    if (p.palm) {
      this.emit({ type: 'palmMove', x: s.x, y: s.y, radius: this.palmRadius(s) });
      return BLOCK;
    }
    return p.blocked ? BLOCK : PASS;
  }

  up(s: PointerSample): Verdict {
    const p = this.pointers.get(s.id);
    if (!p) return PASS;
    p.last = s;
    this.clearLongPress(p);

    if (this.swipe && this.swipe.ids.includes(s.id)) {
      const pts = this.swipe.ids.map((id) => this.pointers.get(id)?.last).filter(Boolean);
      const c = centroid(pts as PointerSample[]);
      const dx = c.x - this.swipe.startX;
      const dy = c.y - this.swipe.startY;
      this.swipe = null;
      if (Math.abs(dx) >= this.opts.swipeDistance && Math.abs(dx) > Math.abs(dy)) {
        this.emit({ type: 'swipe', direction: dx < 0 ? 'next' : 'previous' });
      }
    }

    if (s.kind === 'pen') this.checkPenTap(p);
    this.pointers.delete(s.id);

    if (p.palm) {
      if (!Array.from(this.pointers.values()).some((o) => o.palm)) this.emit({ type: 'palmEnd' });
      return BLOCK;
    }
    return p.blocked ? BLOCK : PASS;
  }

  cancel(id: number): Verdict {
    const p = this.pointers.get(id);
    if (!p) return PASS;
    this.clearLongPress(p);
    this.pointers.delete(id);
    if (this.swipe?.ids.includes(id)) this.swipe = null;
    if (p.palm && !Array.from(this.pointers.values()).some((o) => o.palm)) {
      this.emit({ type: 'palmEnd' });
    }
    return p.blocked ? BLOCK : PASS;
  }

  private checkPenTap(p: Tracked) {
    const { start, last } = p;
    const isTap =
      last.t - start.t <= this.opts.tapMs &&
      Math.hypot(last.x - start.x, last.y - start.y) <= this.opts.moveTolerance;
    if (!isTap) {
      this.lastPenTap = null;
      return;
    }
    const prev = this.lastPenTap;
    if (
      prev &&
      start.t - prev.t <= this.opts.doubleTapMs &&
      Math.hypot(start.x - prev.x, start.y - prev.y) <= this.opts.doubleTapDistance
    ) {
      this.lastPenTap = null;
      this.emit({ type: 'penDoubleTap' });
      return;
    }
    this.lastPenTap = { x: last.x, y: last.y, t: last.t };
  }

  dispose(): void {
    this.clearAllLongPresses();
    this.pointers.clear();
  }
}

function centroid(points: readonly { x: number; y: number }[]) {
  const n = Math.max(points.length, 1);
  return {
    x: points.reduce((s, p) => s + p.x, 0) / n,
    y: points.reduce((s, p) => s + p.y, 0) / n,
  };
}
