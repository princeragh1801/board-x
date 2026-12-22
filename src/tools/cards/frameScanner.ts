import { detectCards, toGray, type DetectedCard } from './detect';

/**
 * Runs card detection on RGBA frames: in a worker where available, otherwise on this thread
 * (tests, very old browsers). One frame at a time; frames arriving meanwhile are skipped.
 */
export class FrameScanner {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, (cards: DetectedCard[]) => void>();
  busy = false;

  constructor(useWorker = typeof Worker !== 'undefined') {
    if (!useWorker) return;
    try {
      this.worker = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ seq: number; cards: DetectedCard[] }>) => {
        this.pending.get(e.data.seq)?.(e.data.cards);
        this.pending.delete(e.data.seq);
      };
    } catch {
      this.worker = null;
    }
  }

  async scan(rgba: Uint8ClampedArray, width: number, height: number): Promise<DetectedCard[]> {
    this.busy = true;
    try {
      if (!this.worker) return detectCards(toGray(rgba, width, height));
      const seq = ++this.seq;
      return await new Promise<DetectedCard[]>((resolve) => {
        this.pending.set(seq, resolve);
        this.worker!.postMessage({ seq, rgba, width, height }, [rgba.buffer]);
      });
    } finally {
      this.busy = false;
    }
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
