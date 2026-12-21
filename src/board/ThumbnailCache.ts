import type { CanvasEngine } from '../canvas/types';
import type { BoardStore } from '../storage/BoardStore';

export const THUMBNAIL_SIZE = 160;

interface Entry {
  version: string;
  url: string;
}

/**
 * Renders small page previews on demand, one at a time, and caches them until the page changes.
 * Thumbnails are only made for pages the strip actually shows, so 50+ pages stay cheap.
 */
export class ThumbnailCache {
  private entries = new Map<string, Entry>();
  private queue: string[] = [];
  private running = false;
  private listeners = new Set<(pageId: string) => void>();

  constructor(
    private readonly store: BoardStore,
    private readonly engine: CanvasEngine,
    private readonly createUrl: (b: Blob) => string = (b) => URL.createObjectURL(b),
    private readonly revokeUrl: (u: string) => void = (u) => URL.revokeObjectURL(u),
  ) {}

  /** Cached thumbnail URL if it is up to date; otherwise schedules a render and returns the stale one. */
  get(pageId: string): string | null {
    const entry = this.entries.get(pageId);
    const version = this.store.pageVersion(pageId);
    if (!entry || entry.version !== version) this.request(pageId);
    return entry?.url ?? null;
  }

  onUpdate(cb: (pageId: string) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private request(pageId: string): void {
    if (!this.queue.includes(pageId)) this.queue.push(pageId);
    void this.run();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const pageId = this.queue.shift()!;
        const version = this.store.pageVersion(pageId);
        if (this.entries.get(pageId)?.version === version) continue;
        const scene = this.store.getPageScene(pageId);
        let url = '';
        if (scene.elements.length) {
          try {
            url = this.createUrl(await this.engine.exportPng(scene, { maxSize: THUMBNAIL_SIZE }));
          } catch {
            url = '';
          }
        }
        const old = this.entries.get(pageId);
        if (old?.url) this.revokeUrl(old.url);
        this.entries.set(pageId, { version, url });
        this.listeners.forEach((l) => l(pageId));
      }
    } finally {
      this.running = false;
    }
  }

  dispose(): void {
    for (const e of this.entries.values()) if (e.url) this.revokeUrl(e.url);
    this.entries.clear();
    this.queue = [];
    this.listeners.clear();
  }
}
