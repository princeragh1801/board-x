import type { CanvasEngine } from '../canvas/types';
import { DEFAULT_GESTURE_OPTIONS } from './gestures/GestureRecognizer';

/**
 * Low-latency "wet ink". The canvas engine draws a stroke a frame or two after the pen moves.
 * This overlay draws the newest bit of the stroke straight away, inside the pointer event, on its
 * own low-latency canvas, and keeps only the last few dozen milliseconds of it. By the time a
 * piece leaves the overlay the real stroke has been drawn underneath, so you see ink under the
 * pen sooner and never a second line.
 */
export interface WetInkOptions {
  /** How long a point stays on the overlay (ms); longer than the engine's own delay */
  trailMs: number;
  /** Overlay line width relative to the stroke's nominal width (kept inside the real stroke) */
  widthFactor: number;
}

export const DEFAULT_WET_INK: WetInkOptions = { trailMs: 80, widthFactor: 4.25 * 0.4 };

interface Point {
  x: number;
  y: number;
  t: number;
}

interface Stroke {
  pointerId: number;
  points: Point[];
  width: number;
  color: string;
  /** Touch strokes start drawing on the first move, once gestures have decided it's ink */
  armed: boolean;
  ended: boolean;
}

/** Minimal 2D context surface used (so tests can record the drawing). */
export type InkContext = Pick<
  CanvasRenderingContext2D,
  | 'clearRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'stroke'
  | 'arc'
  | 'fill'
  | 'setTransform'
  | 'lineWidth'
  | 'strokeStyle'
  | 'fillStyle'
  | 'lineCap'
  | 'lineJoin'
>;

export class WetInk {
  private stroke: Stroke | null = null;
  private raf = 0;
  private dpr = 1;

  constructor(
    private readonly input: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly engine: CanvasEngine,
    private readonly opts: WetInkOptions = DEFAULT_WET_INK,
    private readonly now: () => number = () => performance.now(),
    private readonly ctx: InkContext | null = canvas.getContext('2d', {
      desynchronized: true,
    }),
  ) {}

  attach(): () => void {
    const down = (e: PointerEvent) => this.onDown(e);
    const move = (e: PointerEvent) => this.onMove(e);
    const up = (e: PointerEvent) => this.onUp(e);
    const cancel = (e: PointerEvent) => this.onCancel(e);
    const o = { capture: true, passive: true };
    this.input.addEventListener('pointerdown', down, o);
    this.input.addEventListener('pointermove', move, o);
    this.input.addEventListener('pointerup', up, o);
    this.input.addEventListener('pointercancel', cancel, o);
    return () => {
      this.input.removeEventListener('pointerdown', down, o);
      this.input.removeEventListener('pointermove', move, o);
      this.input.removeEventListener('pointerup', up, o);
      this.input.removeEventListener('pointercancel', cancel, o);
      cancelAnimationFrame(this.raf);
      this.clear();
    };
  }

  /** Points currently shown (for tests and debugging). */
  visiblePoints(): Point[] {
    if (!this.stroke) return [];
    const since = this.now() - this.opts.trailMs;
    const pts = this.stroke.points;
    const first = pts.findIndex((p) => p.t >= since);
    if (first < 0) return [];
    // Keep the point before the window so the tip stays joined to the line.
    return pts.slice(Math.max(0, first - 1));
  }

  private isPalm(e: PointerEvent) {
    const size = DEFAULT_GESTURE_OPTIONS.palmSize;
    return e.pointerType === 'touch' && (e.width >= size || e.height >= size);
  }

  private onDown(e: PointerEvent) {
    if (this.stroke && !this.stroke.ended) {
      // A second finger: pinch/pan, not ink.
      this.cancel();
      return;
    }
    if (this.engine.getTool() !== 'pen' || this.isPalm(e) || e.button > 0) return;
    const ink = this.engine.getInkStyle();
    const view = this.engine.getViewportRect();
    const zoom = view.width ? this.input.clientWidth / view.width : 1;
    this.stroke = {
      pointerId: e.pointerId,
      points: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }],
      width: Math.max(1, ink.width * this.opts.widthFactor * (zoom || 1)),
      color: ink.color,
      armed: e.pointerType !== 'touch',
      ended: false,
    };
    if (this.stroke.armed) this.draw();
  }

  private onMove(e: PointerEvent) {
    const s = this.stroke;
    if (!s || s.ended || e.pointerId !== s.pointerId) return;
    if (!s.armed) {
      // Gestures have had their say: still the pen tool and not a palm means it's ink.
      if (this.engine.getTool() !== 'pen' || this.isPalm(e)) {
        this.cancel();
        return;
      }
      s.armed = true;
    }
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const c of events.length ? events : [e]) {
      s.points.push({ x: c.clientX, y: c.clientY, t: c.timeStamp || e.timeStamp });
    }
    this.draw();
  }

  private onUp(e: PointerEvent) {
    const s = this.stroke;
    if (!s || e.pointerId !== s.pointerId) return;
    s.ended = true;
    this.fadeOut();
  }

  private onCancel(e: PointerEvent) {
    if (this.stroke && e.pointerId === this.stroke.pointerId) this.cancel();
  }

  private cancel() {
    this.stroke = null;
    cancelAnimationFrame(this.raf);
    this.clear();
  }

  /** After the pen lifts, let the tip fade as the engine catches up, then clear. */
  private fadeOut() {
    cancelAnimationFrame(this.raf);
    const step = () => {
      if (!this.stroke) return;
      if (this.visiblePoints().length === 0) {
        this.stroke = null;
        this.clear();
        return;
      }
      this.draw();
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  private fitCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.dpr = dpr;
  }

  private clear() {
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private draw() {
    const ctx = this.ctx;
    const s = this.stroke;
    if (!ctx || !s) return;
    this.fitCanvas();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const rect = this.canvas.getBoundingClientRect();
    const pts = this.visiblePoints();
    if (!pts.length) return;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x - rect.left, pts[0].y - rect.top, s.width / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x - rect.left, pts[0].y - rect.top);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x - rect.left, pts[i].y - rect.top);
    ctx.stroke();
  }
}
