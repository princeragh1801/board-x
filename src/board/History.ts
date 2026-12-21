import type { BoardScene } from '../canvas/types';

/** A change to one page's content. */
export interface SceneEntry {
  kind: 'scene';
  pageId: string;
  before: BoardScene;
  after: BoardScene;
}

/** A change to the page list (add, delete, move…), undone/redone by callbacks. */
export interface PageOpEntry {
  kind: 'pageOp';
  /** Page to show after undo/redo */
  undo: () => string | void;
  redo: () => string | void;
}

export type HistoryEntry = SceneEntry | PageOpEntry;

export const HISTORY_LIMIT = 100;

/**
 * Board-wide undo/redo stack. Entries remember which page they belong to, so undo works across
 * pages: undoing a change on another page opens that page first.
 */
export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  constructor(private readonly limit = HISTORY_LIMIT) {}

  push(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  /** Take the latest entry to undo; the caller applies it. */
  takeUndo(): HistoryEntry | undefined {
    const e = this.undoStack.pop();
    if (e) this.redoStack.push(e);
    return e;
  }

  takeRedo(): HistoryEntry | undefined {
    const e = this.redoStack.pop();
    if (e) this.undoStack.push(e);
    return e;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
