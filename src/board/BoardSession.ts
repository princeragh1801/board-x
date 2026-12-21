import type { BoardScene, CanvasEngine } from '../canvas/types';
import type { BoardStore } from '../storage/BoardStore';

export interface BoardSessionOptions {
  /** Delay before a change is written to the store (ms). Drawing produces many tiny changes. */
  saveDelay?: number;
}

export interface PageState {
  pageIds: string[];
  currentPageId: string;
  currentIndex: number;
}

/**
 * Connects the canvas engine to the board store: loads the current page into the engine,
 * auto-saves the user's edits (debounced) and handles page navigation. Remote changes (from sync)
 * are loaded back in.
 */
export class BoardSession {
  private pageId: string;
  private pending: BoardScene | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private unsubEngine: () => void;
  private unsubPage: () => void = () => undefined;
  private unsubOrder: () => void;
  private readonly saveDelay: number;
  private listeners = new Set<() => void>();
  private state: PageState;

  constructor(
    readonly store: BoardStore,
    readonly engine: CanvasEngine,
    opts: BoardSessionOptions = {},
  ) {
    this.saveDelay = opts.saveDelay ?? 300;
    this.pageId = store.ensureFirstPage();
    this.state = this.computeState();
    this.unsubEngine = engine.onSceneChange((scene) => this.scheduleSave(scene));
    this.unsubOrder = store.observePageOrder(() => this.onPageOrderChanged());
    this.openPage(this.pageId);
  }

  get currentPageId(): string {
    return this.pageId;
  }

  /** Snapshot for React (stable until something changes). */
  getState(): PageState {
    return this.state;
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private computeState(): PageState {
    const pageIds = this.store.pageIds();
    return { pageIds, currentPageId: this.pageId, currentIndex: pageIds.indexOf(this.pageId) };
  }

  private emit(): void {
    this.state = this.computeState();
    this.listeners.forEach((l) => l());
  }

  private onPageOrderChanged(): void {
    if (!this.store.hasPage(this.pageId)) {
      // Current page was removed (here or on another device): go to its neighbour.
      const ids = this.store.pageIds();
      const old = this.state.currentIndex;
      this.pending = null;
      this.openPage(ids[Math.min(Math.max(old, 0), ids.length - 1)]);
    }
    this.emit();
  }

  private openPage(pageId: string): void {
    this.unsubPage();
    this.pageId = pageId;
    this.engine.loadScene(this.store.getPageScene(pageId));
    this.unsubPage = this.store.observePage(pageId, () => {
      if (!this.pending) this.engine.loadScene(this.store.getPageScene(this.pageId));
    });
  }

  /** Switch to another page, saving the current one first. */
  goToPage(pageId: string): void {
    if (pageId === this.pageId || !this.store.hasPage(pageId)) return;
    this.flush();
    this.openPage(pageId);
    this.emit();
  }

  goToIndex(index: number): void {
    const ids = this.store.pageIds();
    if (index >= 0 && index < ids.length) this.goToPage(ids[index]);
  }

  nextPage(): void {
    this.goToIndex(this.state.currentIndex + 1);
  }

  previousPage(): void {
    this.goToIndex(this.state.currentIndex - 1);
  }

  /** Add an empty page after the current one and open it. */
  addPage(): string {
    this.flush();
    const id = this.store.addPage(this.state.currentIndex + 1);
    this.goToPage(id);
    return id;
  }

  duplicatePage(pageId: string = this.pageId): string {
    this.flush();
    const id = this.store.duplicatePage(pageId);
    this.goToPage(id);
    return id;
  }

  deletePage(pageId: string = this.pageId): void {
    this.flush();
    this.store.deletePage(pageId);
  }

  movePage(pageId: string, toIndex: number): void {
    this.flush();
    this.store.movePage(pageId, toIndex);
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
    if (this.store.getPage(this.pageId)) this.store.setPageScene(this.pageId, scene);
  }

  dispose(): void {
    this.flush();
    this.unsubEngine();
    this.unsubPage();
    this.unsubOrder();
    this.listeners.clear();
  }
}
