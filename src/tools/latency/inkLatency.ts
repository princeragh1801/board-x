/**
 * Pen-down-to-pixel measurement. For every pen/touch/mouse event on the board it notes the event's
 * time stamp (when the input arrived), then checks the board's canvases on each animation frame
 * until ink shows at that spot. The difference is the time until the stroke is in the canvas,
 * ready for the next screen refresh. The screen itself adds its own refresh and panel delay on top
 * (about one frame), which software cannot see.
 */
export type SampleKind = 'down' | 'move';

export interface LatencyStats {
  count: number;
  median: number;
  p95: number;
  max: number;
  mean: number;
}

export interface LatencyReport {
  down: LatencyStats;
  move: LatencyStats;
  userAgent: string;
  devicePixelRatio: number;
  at: string;
}

const EMPTY: LatencyStats = { count: 0, median: 0, p95: 0, max: 0, mean: 0 };

export function summarize(samples: readonly number[]): LatencyStats {
  if (!samples.length) return EMPTY;
  const s = [...samples].sort((a, b) => a - b);
  const at = (q: number) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    count: s.length,
    median: round(at(0.5)),
    p95: round(at(0.95)),
    max: round(s[s.length - 1]),
    mean: round(s.reduce((a, b) => a + b, 0) / s.length),
  };
}

/** Is there ink (a non-white, visible pixel) within `r` px of a client point on this canvas? */
export function inkAt(canvas: HTMLCanvasElement, clientX: number, clientY: number, r = 2): boolean {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  const x = Math.round((clientX - rect.left) * sx) - r;
  const y = Math.round((clientY - rect.top) * sy) - r;
  if (x < 0 || y < 0 || x + 2 * r >= canvas.width || y + 2 * r >= canvas.height) return false;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const data = ctx.getImageData(x, y, 2 * r + 1, 2 * r + 1).data;
  for (let i = 0; i < data.length; i += 4) {
    const [red, green, blue, alpha] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (alpha > 64 && red + green + blue < 600) return true;
  }
  return false;
}

interface Pending {
  kind: SampleKind;
  t: number;
  x: number;
  y: number;
}

const GIVE_UP_MS = 500;

export class InkLatencyProbe {
  private pending: Pending[] = [];
  private samples: Record<SampleKind, number[]> = { down: [], move: [] };
  private raf = 0;
  private listeners = new Set<() => void>();
  private stopFns: (() => void)[] = [];

  /**
   * @param board events count only when they land on this element
   * @param canvases every canvas that can show ink
   * @param listenOn where to listen; the window's capture phase sees events before any drawing
   *   code does, so "was there ink already?" is answered before the stroke is drawn
   */
  constructor(
    private readonly board: HTMLElement,
    private readonly canvases: () => HTMLCanvasElement[],
    private readonly now: () => number = () => performance.now(),
    private readonly listenOn: EventTarget = window,
  ) {}

  start(): void {
    const onBoard = (e: PointerEvent) => this.board.contains(e.target as Node);
    const onDown = (e: Event) => {
      const p = e as PointerEvent;
      if (onBoard(p)) this.track('down', p);
    };
    const onMove = (e: Event) => {
      const p = e as PointerEvent;
      if (p.buttons && onBoard(p)) this.track('move', p);
    };
    this.listenOn.addEventListener('pointerdown', onDown, true);
    this.listenOn.addEventListener('pointermove', onMove, true);
    this.stopFns.push(() => {
      this.listenOn.removeEventListener('pointerdown', onDown, true);
      this.listenOn.removeEventListener('pointermove', onMove, true);
    });
    // Check right after each frame is painted: a message posted from a frame callback runs once
    // that frame's callbacks (including the canvas's own drawing) and paint are done.
    const channel = new MessageChannel();
    channel.port1.onmessage = () => this.check();
    const loop = () => {
      channel.port2.postMessage(null);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.stopFns.push(() => channel.port1.close());
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.stopFns.forEach((f) => f());
    this.stopFns = [];
    this.pending = [];
  }

  reset(): void {
    this.samples = { down: [], move: [] };
    this.pending = [];
    this.emit();
  }

  /** Called on each animation frame (exposed for tests). */
  check(): void {
    if (!this.pending.length) return;
    const now = this.now();
    const canvases = this.canvases();
    const still: Pending[] = [];
    for (const p of this.pending) {
      if (canvases.some((c) => inkAt(c, p.x, p.y))) this.samples[p.kind].push(now - p.t);
      else if (now - p.t < GIVE_UP_MS) still.push(p);
    }
    const changed = still.length !== this.pending.length;
    this.pending = still;
    if (changed) this.emit();
  }

  report(): LatencyReport {
    return {
      down: summarize(this.samples.down),
      move: summarize(this.samples.move),
      userAgent: navigator.userAgent,
      devicePixelRatio: window.devicePixelRatio,
      at: new Date().toISOString(),
    };
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private track(kind: SampleKind, e: PointerEvent) {
    // Skip spots that already have ink (crossing an earlier line) — they'd read as 0 ms.
    if (this.canvases().some((c) => inkAt(c, e.clientX, e.clientY))) return;
    this.pending.push({ kind, t: e.timeStamp, x: e.clientX, y: e.clientY });
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }
}
