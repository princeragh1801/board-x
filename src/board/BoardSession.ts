import type { BoardScene, CanvasEngine } from '../canvas/types';
import type { BoardStore } from '../storage/BoardStore';

export interface BoardSessionOptions {
  /** Delay before a change is written to the store (ms). Drawing produces many tiny changes. */
  saveDelay?: number;
}

/**
 * Connects the canvas engine to the board store: loads the current page into the engine and
 * auto-saves the user's edits (debounced). Remote changes (from sync) are loaded back in.
 */
export class BoardSession {
  private pageId: string;
  private pending: BoardScene | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private unsubEngine: () => void;
  private unsubPage: () => void = () => undefined;
  private readonly saveDelay: number;

  constructor(
    readonly store: BoardStore,
    readonly engine: CanvasEngine,
    opts: BoardSessionOptions = {},
  ) {
    this.saveDelay = opts.saveDelay ?? 300;
    this.pageId = store.ensureFirstPage();
    this.unsubEngine = engine.onSceneChange((scene) => this.scheduleSave(scene));
    this.openPage(this.pageId);
  }

  get currentPageId(): string {
    return this.pageId;
  }

  private openPage(pageId: string): void {
    this.unsubPage();
    this.pageId = pageId;
    this.engine.loadScene(this.store.getPageScene(pageId));
    this.unsubPage = this.store.observePage(pageId, () => {
      if (!this.pending) this.engine.loadScene(this.store.getPageScene(this.pageId));
    });
  }

  private scheduleSave(scene: BoardScene): void {
    this.pending = scene;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.saveDelay);
  }

  /** Write any pending change now (e.g. before switching pages or when the tab is hidden). */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending) return;
    const scene = this.pending;
    this.pending = null;
    this.store.setPageScene(this.pageId, scene);
  }

  dispose(): void {
    this.flush();
    this.unsubEngine();
    this.unsubPage();
  }
}
