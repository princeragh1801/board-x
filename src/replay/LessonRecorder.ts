import type { BoardScene, CanvasEngine } from '../canvas/types';
import { TimelineRecorder, type Timeline } from './timeline';

/** While a stroke is being drawn, the board is captured at most this often (ms). */
export const DRAW_CAPTURE_MS = 100;
/** Changes that don't come from this canvas (another device, page loads) are picked up this often. */
export const POLL_MS = 1000;

export interface PageSource {
  readonly currentPageId: string;
  subscribe(cb: () => void): () => void;
}

export interface RecorderOptions {
  /** Microphone stream; the voice is recorded with the board when given */
  stream?: MediaStream | null;
  now?: () => number;
}

/** Audio formats in order of preference (the first one this browser can record is used). */
const AUDIO_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

function pickAudioType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return AUDIO_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
}

/**
 * Records a lesson: every change on the board (stroke by stroke) and page switches, with the
 * voice from the microphone. Board times are measured from the moment the audio starts, so
 * playback stays in step with the voice.
 */
export class LessonRecorder {
  private readonly rec = new TimelineRecorder();
  private readonly now: () => number;
  private readonly t0: number;
  private readonly media: MediaRecorder | null = null;
  private readonly chunks: Blob[] = [];
  private readonly unsubs: (() => void)[] = [];
  private drawTimer: ReturnType<typeof setTimeout> | null = null;
  private latest: BoardScene | null = null;
  private stopped = false;
  readonly startedAt = Date.now();

  constructor(
    private readonly engine: CanvasEngine,
    private readonly pages: PageSource,
    private readonly opts: RecorderOptions = {},
  ) {
    this.now = opts.now ?? (() => performance.now());
    const stream = opts.stream;
    if (stream && typeof MediaRecorder !== 'undefined') {
      const mimeType = pickAudioType();
      try {
        this.media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        this.media.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
        this.media.start(1000);
      } catch {
        this.media = null;
      }
    }
    this.t0 = this.now();
    this.capture();
    this.unsubs.push(
      engine.onSceneChange((scene, info) => {
        this.latest = scene;
        if (info.settled) this.capture(scene);
        else if (!this.drawTimer) {
          this.drawTimer = setTimeout(() => {
            this.drawTimer = null;
            this.capture(this.latest ?? undefined);
          }, DRAW_CAPTURE_MS);
        }
      }),
      pages.subscribe(() => this.capture()),
    );
    const poll = setInterval(() => this.capture(), POLL_MS);
    this.unsubs.push(() => clearInterval(poll));
  }

  get hasAudio(): boolean {
    return this.media !== null;
  }

  /** ms since the recording started */
  elapsed(): number {
    return Math.max(0, this.now() - this.t0);
  }

  private capture(scene: BoardScene = this.engine.getScene()): void {
    if (this.stopped) return;
    this.rec.capture(this.pages.currentPageId, scene, Math.round(this.elapsed()));
  }

  /** Stop and return the board timeline and the voice. */
  async stop(): Promise<{ timeline: Timeline; audio?: Blob }> {
    if (this.drawTimer) clearTimeout(this.drawTimer);
    this.capture();
    const end = Math.round(this.elapsed());
    this.stopped = true;
    this.unsubs.forEach((u) => u());
    const timeline = this.rec.finish(end);
    let audio: Blob | undefined;
    if (this.media) {
      const media = this.media;
      if (media.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          media.onstop = () => resolve();
          media.stop();
        });
      }
      if (this.chunks.length)
        audio = new Blob(this.chunks, { type: media.mimeType || 'audio/webm' });
    }
    this.opts.stream?.getTracks().forEach((t) => t.stop());
    return { timeline, audio };
  }
}
