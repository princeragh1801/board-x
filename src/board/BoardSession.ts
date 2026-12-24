import type { BoardScene, CanvasEngine } from '../canvas/types';
import type { BoardStore } from '../storage/BoardStore';
import { History, sameScene, type HistoryEntry } from './History';

/** Deleted pages can be recovered for 30 days. */
export const DELETED_PAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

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
  private collapseNext = false;
  /** The page as the canvas last had it in step with the store; local edits are diffed against it */
  private base: BoardScene = { elements: [], files: {} };
  /** Another device changed the page while a local edit was pending */
  private remoteWaiting = false;
  /** A stroke or drag is under way (the last canvas report was not settled) */
  private drawing = false;

  constructor(
    readonly store: BoardStore,
    readonly engine: CanvasEngine,
    opts: BoardSessionOptions = {},
  ) {
    this.saveDelay = opts.saveDelay ?? 300;
    this.pageId = store.ensureFirstPage();
    store.purgeDeletedBefore(Date.now() - DELETED_PAGE_RETENTION_MS);
    this.state = this.computeState();
    this.unsubEngine = engine.onSceneChange((scene, info) => {
      this.drawing = !info.settled;
      this.scheduleSave(scene);
      // A finished stroke/drag is one undo step: commit it now rather than after the save delay.
      if (info.settled) this.flush();
    });
    this.unsubOrder = store.observePageOrder(() => this.onPageOrderChanged());
    // The board is usable before storage has loaded: keep anything drawn in the meantime.
    const drawnEarly = engine.getScene();
    this.openPage(this.pageId);
    this.adoptEarlyDrawing(drawnEarly);
  }

  private adoptEarlyDrawing(early: BoardScene): void {
    if (!early.elements.length) return;
    const stored = this.store.getPageScene(this.pageId);
    const known = new Set(stored.elements.map((e) => e.id));
    const extra = early.elements.filter((e) => !known.has(e.id));
    if (!extra.length) return;
    const merged: BoardScene = {
      elements: [...stored.elements, ...extra],
      files: { ...stored.files, ...early.files },
    };
    this.engine.loadScene(merged);
    this.pending = merged;
    this.flush();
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
    this.remoteWaiting = false;
    this.loadFromStore();
    // Changes from elsewhere (another device, or storage loading late) are shown straight away,
    // unless the user is in the middle of an edit: then they're merged in when it's saved.
    this.unsubPage = this.store.observePage(pageId, () => {
      if (this.pending) this.remoteWaiting = true;
      else this.loadFromStore();
    });
  }

  /** Show the stored page on the canvas and make it the base for the next local edit. */
  private loadFromStore(): void {
    const scene = this.store.getPageScene(this.pageId);
    this.remoteWaiting = false;
    this.base = scene;
    this.engine.loadScene(scene);
  }

  /** Show the stored current page again (e.g. after a lesson replay used the canvas). */
  reload(): void {
    this.flush();
    this.loadFromStore();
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

  /** Record a page-list change as one undo step. */
  private pushPageOp(undo: () => string | void, redo: () => string | void): void {
    this.history.push({ kind: 'pageOp', undo, redo });
    this.emit();
  }

  /** Add an empty page after the current one and open it. Undoable. */
  addPage(): string {
    this.flush();
    const from = this.pageId;
    const id = this.store.addPage(this.state.currentIndex + 1);
    this.goToPage(id);
    let at = -1;
    this.pushPageOp(
      () => {
        at = this.store.pageIndex(id);
        this.store.deletePage(id);
        return from;
      },
      () => {
        this.store.restorePage(id, at);
        return id;
      },
    );
    return id;
  }

  /**
   * Insert new pages with content after the current page (e.g. an imported PDF) and open the first.
   * Undo removes them all in one step.
   */
  insertPages(scenes: readonly BoardScene[]): string[] {
    if (!scenes.length) return [];
    this.flush();
    const from = this.pageId;
    const at = this.state.currentIndex + 1;
    const ids = this.store.insertPages(at, scenes);
    this.goToPage(ids[0]);
    this.pushPageOp(
      () => {
        ids.forEach((id) => this.store.purgePage(id));
        return from;
      },
      () => {
        this.store.insertPages(at, scenes, ids);
        return ids[0];
      },
    );
    return ids;
  }

  /** Every page's content in order (saving the current page first), e.g. for export. */
  allPageScenes(): BoardScene[] {
    this.flush();
    return this.store.pageIds().map((id) => this.store.getPageScene(id));
  }

  /**
   * Replace the whole board with these pages (opening a board file) and open the first. The old
   * pages go to "Recently deleted", and Undo brings the old board back in one step.
   */
  replaceAllPages(scenes: readonly BoardScene[]): string[] {
    if (!scenes.length) return [];
    this.flush();
    const from = this.pageId;
    const oldIds = this.store.pageIds();
    const apply = (ids?: readonly string[]) => {
      const added = this.store.insertPages(this.store.pageIds().length, scenes, ids);
      this.goToPage(added[0]);
      oldIds.forEach((id) => this.store.deletePage(id));
      return added;
    };
    const ids = apply();
    this.pushPageOp(
      () => {
        oldIds.forEach((id, i) => this.store.restorePage(id, i));
        ids.forEach((id) => this.store.purgePage(id));
        return from;
      },
      () => {
        apply(ids);
        return ids[0];
      },
    );
    return ids;
  }

  /** Copy a page (inserted after it) and open the copy. Undoable. */
  duplicatePage(pageId: string = this.pageId): string {
    this.flush();
    const id = this.store.duplicatePage(pageId);
    this.goToPage(id);
    let at = -1;
    this.pushPageOp(
      () => {
        at = this.store.pageIndex(id);
        this.store.deletePage(id);
        return pageId;
      },
      () => {
        this.store.restorePage(id, at);
        return id;
      },
    );
    return id;
  }

  /** Delete a page; it can be brought back with Undo or from "Recently deleted". */
  deletePage(pageId: string = this.pageId): void {
    this.flush();
    if (!this.store.hasPage(pageId)) return;
    const index = this.store.pageIndex(pageId);
    let replacement = this.store.deletePage(pageId);
    this.pushPageOp(
      () => {
        this.store.restorePage(pageId, index);
        // Deleting the last page added a blank one; take it away again.
        if (replacement) this.store.purgePage(replacement);
        return pageId;
      },
      () => {
        replacement = this.store.deletePage(pageId);
        return replacement ?? undefined;
      },
    );
  }

  /**
   * Delete every page except this one and open it. One undo step brings them all back; each also
   * goes to "Recently deleted". Returns how many pages were deleted.
   */
  deleteOtherPages(keepId: string = this.pageId): number {
    this.flush();
    if (!this.store.hasPage(keepId)) return 0;
    const before = this.store.pageIds();
    const others = before.filter((id) => id !== keepId);
    if (!others.length) return 0;
    const from = this.pageId;
    const apply = () => {
      this.goToPage(keepId);
      others.forEach((id) => this.store.deletePage(id));
    };
    apply();
    this.pushPageOp(
      () => {
        // Back where each was: restoring in board order puts every page at its old index
        before.forEach((id, i) => {
          if (id !== keepId) this.store.restorePage(id, i);
        });
        return from;
      },
      () => {
        apply();
        return keepId;
      },
    );
    return others.length;
  }

  /** Bring back a page from "Recently deleted" (to where it was) and open it. Undoable. */
  restorePage(pageId: string): void {
    this.flush();
    if (this.store.restorePage(pageId) < 0) return;
    this.goToPage(pageId);
    const from = this.pageId;
    let at = -1;
    this.pushPageOp(
      () => {
        at = this.store.pageIndex(pageId);
        this.store.deletePage(pageId);
        return undefined;
      },
      () => {
        this.store.restorePage(pageId, at);
        return from;
      },
    );
  }

  /**
   * Bring back these deleted pages (by default all of "Recently deleted"), each where it was. The
   * current page stays open. One undo step. Returns how many came back.
   */
  restorePages(ids: readonly string[] = this.store.deletedPageIds()): number {
    this.flush();
    // Newest deletion first: each goes back to the place it had when it was deleted, which
    // replays the deletions backwards and rebuilds the old order
    const order = ids
      .filter((id) => !this.store.hasPage(id) && this.store.deletedAt(id) !== undefined)
      .sort((a, b) => this.store.deletedAt(b)! - this.store.deletedAt(a)!);
    if (!order.length) return 0;
    const from = this.pageId;
    const places = order.map((id) => this.store.restorePage(id));
    this.pushPageOp(
      () => {
        [...order].reverse().forEach((id) => this.store.deletePage(id));
        return from;
      },
      () => {
        order.forEach((id, i) => this.store.restorePage(id, places[i]));
        return from;
      },
    );
    return order.length;
  }

  /** Move a page to another position. Undoable. */
  movePage(pageId: string, toIndex: number): void {
    this.flush();
    const from = this.store.pageIndex(pageId);
    this.store.movePage(pageId, toIndex);
    const to = this.store.pageIndex(pageId);
    if (from < 0 || from === to) return;
    this.pushPageOp(
      () => {
        this.store.movePage(pageId, from);
        return pageId;
      },
      () => {
        this.store.movePage(pageId, to);
        return pageId;
      },
    );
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
    // Reverse only this step's own changes, so edits made since on other devices survive.
    const [from, to] =
      direction === 'undo' ? [entry.after, entry.before] : [entry.before, entry.after];
    this.store.applySceneChanges(entry.pageId, from, to);
    if (entry.pageId === this.pageId) this.loadFromStore();
  }

  /** Write any pending change now (e.g. before switching pages or when the tab is hidden). */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending) return;
    const scene = this.pending;
    this.pending = null;
    if (!this.store.getPage(this.pageId)) return;
    const before = this.base;
    if (!sameScene(before, scene)) {
      this.history.push(
        { kind: 'scene', pageId: this.pageId, before, after: scene },
        { collapse: this.collapseNext },
      );
      this.collapseNext = false;
    }
    // Write only what this user changed, on top of whatever the store has now.
    this.store.applySceneChanges(this.pageId, before, scene);
    this.base = scene;
    // Bring in changes from other devices that arrived during the edit (not mid-stroke: that
    // would disturb the line being drawn; they come in when the stroke ends).
    if (this.remoteWaiting && !this.drawing) this.loadFromStore();
    this.emit();
  }

  /**
   * Remove elements that a gesture drew by accident (e.g. the dot under a long press) without
   * leaving an undo step behind.
   */
  discardElements(ids: readonly string[]): void {
    if (!ids.length) return;
    this.flush();
    this.collapseNext = true;
    // The engine may report the deletion asynchronously; the flag is consumed by the next flush
    // that records a change, with a safety reset in case nothing changes.
    this.engine.deleteElements(ids);
    setTimeout(() => (this.collapseNext = false), 1000);
  }

  dispose(): void {
    this.flush();
    this.unsubEngine();
    this.unsubPage();
    this.unsubOrder();
    this.listeners.clear();
  }
}
