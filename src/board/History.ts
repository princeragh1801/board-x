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

/** Same elements at the same versions (element shapes are compared by id + version). */
export function sameScene(a: BoardScene, b: BoardScene): boolean {
  if (a.elements.length !== b.elements.length) return false;
  return a.elements.every((el, i) => {
    const other = b.elements[i];
    return other.id === el.id && other.version === el.version && el.version !== undefined;
  });
}

/**
 * Board-wide undo/redo stack. Entries remember which page they belong to, so undo works across
 * pages: undoing a change on another page opens that page first.
 */
export class History {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  constructor(private readonly limit = HISTORY_LIMIT) {}

  /**
   * Add a step. With `collapse`, a change that exactly reverses the previous one (e.g. a gesture
   * removing the dot its own tap drew) cancels it instead of adding a step. This is opt-in: an
   * ordinary "draw then erase" must stay two undoable steps.
   */
  push(entry: HistoryEntry, opts: { collapse?: boolean } = {}): void {
    const last = this.undoStack[this.undoStack.length - 1];
    if (
      opts.collapse &&
      entry.kind === 'scene' &&
      last?.kind === 'scene' &&
      last.pageId === entry.pageId &&
      sameScene(last.before, entry.after)
    ) {
      this.undoStack.pop();
      this.redoStack = [];
      return;
    }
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
