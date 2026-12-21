import type { BoardScene, CanvasEngine } from '../canvas/types';
import type { BoardStore } from '../storage/BoardStore';
import { History, type HistoryEntry } from './History';

export interface BoardSessionOptions {
  /** Delay before a change is written to the store (ms). Drawing produces many tiny changes. */
  saveDelay?: number;
}

export interface PageState {
  pageIds: string[];
  currentPageId: string;
  currentIndex: number;
  canUndo: boolean;
  canRedo: boolean;
}

function sameScene(a: BoardScene, b: BoardScene): boolean {
  if (a.elements.length !== b.elements.length) return false;
  return a.elements.every((el, i) => {
    const other = b.elements[i];
    return other.id === el.id && other.version === el.version && el.version !== undefined;
  });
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
  readonly history = new History();

  constructor(
    readonly store: BoardStore,
    readonly engine: CanvasEngine,
    opts: BoardSessionOptions = {},
  ) {
    this.saveDelay = opts.saveDelay ?? 300;
    this.pageId = store.ensureFirstPage();
    this.state = this.computeState();
    this.unsubEngine = engine.onSceneChange((scene, info) => {
      this.scheduleSave(scene);
      // A finished stroke/drag is one undo step: commit it now rather than after the save delay.
      if (info.settled) this.flush();
    });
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
    return {
      pageIds,
      currentPageId: this.pageId,
      currentIndex: pageIds.indexOf(this.pageId),
      canUndo: this.history.canUndo() || this.pending !== null,
      canRedo: this.history.canRedo() && this.pending === null,
    };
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
    const first = this.pending === null;
    this.pending = scene;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.saveDelay);
    if (first) this.emit(); // undo becomes available straight away
  }

  /** Undo the latest change on any page (opens that page). */
  undo(): void {
    this.flush();
    const entry = this.history.takeUndo();
    if (entry) this.apply(entry, 'undo');
    this.emit();
  }

  redo(): void {
    this.flush();
    const entry = this.history.takeRedo();
    if (entry) this.apply(entry, 'redo');
    this.emit();
  }

  private apply(entry: HistoryEntry, direction: 'undo' | 'redo'): void {
    if (entry.kind === 'pageOp') {
      const target = direction === 'undo' ? entry.undo() : entry.redo();
      if (target && this.store.hasPage(target)) this.goToPage(target);
      return;
    }
    if (!this.store.getPage(entry.pageId)) return;
    if (this.store.hasPage(entry.pageId)) this.goToPage(entry.pageId);
    const scene = direction === 'undo' ? entry.before : entry.after;
    this.store.setPageScene(entry.pageId, scene);
    if (entry.pageId === this.pageId) this.engine.loadScene(scene);
  }

  /** Write any pending change now (e.g. before switching pages or when the tab is hidden). */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending) return;
    const scene = this.pending;
    this.pending = null;
    if (!this.store.getPage(this.pageId)) return;
    const before = this.store.getPageScene(this.pageId);
    if (!sameScene(before, scene)) {
      this.history.push({ kind: 'scene', pageId: this.pageId, before, after: scene });
    }
    this.store.setPageScene(this.pageId, scene);
    this.emit();
  }

  dispose(): void {
    this.flush();
    this.unsubEngine();
    this.unsubPage();
    this.unsubOrder();
    this.listeners.clear();
  }
}
