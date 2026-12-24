import * as Y from 'yjs';
import type { BoardScene, SceneElement } from '../canvas/types';

/**
 * Local-first board document, stored as a Yjs CRDT so it can later sync between devices without
 * conflicts (T19).
 *
 * Layout of the Y.Doc:
 *   pageOrder: Y.Array<string>   — page ids in display order
 *   pageData:  Y.Map<Y.Map>      — page id → page map
 *     elements: Y.Map<elementId, SceneElement JSON>
 *     files:    Y.Map<fileId, file JSON>
 *     createdAt, deletedAt?: number
 *   meta: Y.Map                  — board-level settings (title, createdAt)
 *
 * Keeping order separate from content makes reordering cheap and lets deleted pages keep their
 * content so they can be restored. Elements are keyed by id so concurrent edits merge cleanly.
 */

export const LOCAL_ORIGIN = 'local';

export type PageMap = Y.Map<unknown>;

let pageCounter = 0;
export function newPageId(): string {
  pageCounter += 1;
  return `p${Date.now().toString(36)}${pageCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function compareElements(a: SceneElement, b: SceneElement): number {
  const ai = a.index ?? '';
  const bi = b.index ?? '';
  if (ai === bi) return 0;
  return ai < bi ? -1 : 1;
}

export class BoardStore {
  readonly doc: Y.Doc;
  readonly pageOrder: Y.Array<string>;
  readonly pageData: Y.Map<PageMap>;
  readonly meta: Y.Map<unknown>;

  private lastDeletedAt = 0;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.pageOrder = doc.getArray<string>('pageOrder');
    this.pageData = doc.getMap<PageMap>('pageData');
    this.meta = doc.getMap('meta');
  }

  /** Make sure the board has at least one page (call after persistence has loaded). */
  ensureFirstPage(): string {
    if (this.pageOrder.length === 0) {
      this.doc.transact(() => {
        this.insertNewPage(0);
        if (!this.meta.has('createdAt')) this.meta.set('createdAt', Date.now());
      }, LOCAL_ORIGIN);
    }
    return this.pageIds()[0];
  }

  private createPageMap(): PageMap {
    const page = new Y.Map<unknown>();
    page.set('elements', new Y.Map<SceneElement>());
    page.set('files', new Y.Map<unknown>());
    page.set('createdAt', Date.now());
    return page;
  }

  private insertNewPage(index: number, id: string = newPageId()): string {
    this.pageData.set(id, this.createPageMap());
    this.pageOrder.insert(index, [id]);
    return id;
  }

  pageIds(): string[] {
    return this.pageOrder.toArray();
  }

  pageCount(): number {
    return this.pageOrder.length;
  }

  pageIndex(pageId: string): number {
    return this.pageOrder.toArray().indexOf(pageId);
  }

  getPage(pageId: string): PageMap | undefined {
    return this.pageData.get(pageId);
  }

  hasPage(pageId: string): boolean {
    return this.pageIndex(pageId) >= 0;
  }

  /** Insert an empty page at `index` (defaults to the end) and return its id. */
  addPage(index: number = this.pageOrder.length): string {
    let id = '';
    this.doc.transact(() => {
      id = this.insertNewPage(Math.max(0, Math.min(index, this.pageOrder.length)));
    }, LOCAL_ORIGIN);
    return id;
  }

  /** Insert several pages with content at `index`, in one change. Returns their ids. */
  insertPages(index: number, scenes: readonly BoardScene[], ids?: readonly string[]): string[] {
    const out: string[] = [];
    this.doc.transact(() => {
      let at = Math.max(0, Math.min(index, this.pageOrder.length));
      scenes.forEach((scene, i) => {
        const id = this.insertNewPage(at++, ids?.[i]);
        this.setPageScene(id, scene);
        out.push(id);
      });
    }, LOCAL_ORIGIN);
    return out;
  }

  /** Copy a page and insert the copy right after it. */
  duplicatePage(pageId: string): string {
    const index = this.pageIndex(pageId);
    if (index < 0) throw new Error(`Unknown page ${pageId}`);
    const scene = this.getPageScene(pageId);
    let id = '';
    this.doc.transact(() => {
      id = this.insertNewPage(index + 1);
      this.setPageScene(id, scene);
    }, LOCAL_ORIGIN);
    return id;
  }

  /**
   * Remove a page from the board. Its content is kept (marked with `deletedAt`) so it can be
   * restored. The board always keeps one page: deleting the last page adds a fresh blank one,
   * whose id is returned.
   */
  deletePage(pageId: string): string | null {
    const index = this.pageIndex(pageId);
    if (index < 0) return null;
    let replacement: string | null = null;
    this.doc.transact(() => {
      if (this.pageOrder.length === 1) replacement = this.insertNewPage(1);
      this.pageOrder.delete(index, 1);
      const page = this.getPage(pageId);
      // Never the same time twice: restoring newest first replays deletions exactly
      const at = Math.max(Date.now(), this.lastDeletedAt + 1);
      this.lastDeletedAt = at;
      page?.set('deletedAt', at);
      page?.set('deletedIndex', index);
    }, LOCAL_ORIGIN);
    return replacement;
  }

  /**
   * Pages that were deleted and can be restored, newest first. Blank pages are left out unless
   * `includeEmpty` is set (nobody needs to recover an empty page).
   */
  deletedPageIds(opts: { includeEmpty?: boolean } = {}): string[] {
    const live = new Set(this.pageIds());
    return Array.from(this.pageData.entries())
      .filter(([id, page]) => !live.has(id) && typeof page.get('deletedAt') === 'number')
      .filter(([, page]) => opts.includeEmpty || this.elementsMap(page).size > 0)
      .sort((a, b) => (b[1].get('deletedAt') as number) - (a[1].get('deletedAt') as number))
      .map(([id]) => id);
  }

  deletedAt(pageId: string): number | undefined {
    return this.getPage(pageId)?.get('deletedAt') as number | undefined;
  }

  /**
   * Put a deleted page back on the board, by default where it was. Returns the index it went to,
   * or -1 if it can't be restored.
   */
  restorePage(pageId: string, index?: number): number {
    const page = this.getPage(pageId);
    if (!page || this.hasPage(pageId)) return -1;
    const wanted =
      index ?? (page.get('deletedIndex') as number | undefined) ?? this.pageOrder.length;
    const at = Math.max(0, Math.min(wanted, this.pageOrder.length));
    this.doc.transact(() => {
      page.delete('deletedAt');
      page.delete('deletedIndex');
      this.pageOrder.insert(at, [pageId]);
    }, LOCAL_ORIGIN);
    return at;
  }

  /** Remove a page and its content for good. */
  purgePage(pageId: string): void {
    const index = this.pageIndex(pageId);
    this.doc.transact(() => {
      if (index >= 0) this.pageOrder.delete(index, 1);
      this.pageData.delete(pageId);
    }, LOCAL_ORIGIN);
  }

  /** Permanently remove pages deleted before `timestamp` (keeps the document from growing). */
  purgeDeletedBefore(timestamp: number): number {
    const old = this.deletedPageIds({ includeEmpty: true }).filter(
      (id) => (this.deletedAt(id) ?? Infinity) < timestamp,
    );
    if (old.length) {
      this.doc.transact(() => old.forEach((id) => this.pageData.delete(id)), LOCAL_ORIGIN);
    }
    return old.length;
  }

  /** Move a page to a new position in the page order. */
  movePage(pageId: string, toIndex: number): void {
    const from = this.pageIndex(pageId);
    if (from < 0) return;
    const to = Math.max(0, Math.min(toIndex, this.pageOrder.length - 1));
    if (from === to) return;
    this.doc.transact(() => {
      this.pageOrder.delete(from, 1);
      this.pageOrder.insert(to, [pageId]);
    }, LOCAL_ORIGIN);
  }

  private elementsMap(page: PageMap): Y.Map<SceneElement> {
    return page.get('elements') as Y.Map<SceneElement>;
  }

  private filesMap(page: PageMap): Y.Map<unknown> {
    return page.get('files') as Y.Map<unknown>;
  }

  getPageScene(pageId: string): BoardScene {
    const page = this.getPage(pageId);
    if (!page) return { elements: [], files: {} };
    const elements = Array.from(this.elementsMap(page).values()).sort(compareElements);
    const files = Object.fromEntries(this.filesMap(page).entries());
    return { elements, files };
  }

  /**
   * Store a page's scene, writing only the elements and files that changed so the update is small
   * and merges well with edits from other devices.
   */
  setPageScene(pageId: string, scene: BoardScene, origin: unknown = LOCAL_ORIGIN): void {
    const page = this.getPage(pageId);
    if (!page) throw new Error(`Unknown page ${pageId}`);
    const elements = this.elementsMap(page);
    const files = this.filesMap(page);
    this.doc.transact(() => {
      const keep = new Set<string>();
      for (const el of scene.elements) {
        keep.add(el.id);
        const prev = elements.get(el.id);
        if (!prev || prev.version !== el.version || el.version === undefined) {
          elements.set(el.id, JSON.parse(JSON.stringify(el)) as SceneElement);
        }
      }
      for (const id of Array.from(elements.keys())) if (!keep.has(id)) elements.delete(id);

      const keepFiles = new Set(Object.keys(scene.files));
      for (const [id, file] of Object.entries(scene.files)) if (!files.has(id)) files.set(id, file);
      for (const id of Array.from(files.keys())) if (!keepFiles.has(id)) files.delete(id);
    }, origin);
  }

  /**
   * Apply only what changed between two versions of a page (`from` → `to`) on top of what is
   * stored now. Unlike `setPageScene`, elements that are in the store but in neither scene (for
   * example strokes another device added meanwhile) are left alone, so live co-editing never loses
   * someone else's ink.
   */
  applySceneChanges(
    pageId: string,
    from: BoardScene,
    to: BoardScene,
    origin: unknown = LOCAL_ORIGIN,
  ): void {
    const page = this.getPage(pageId);
    if (!page) throw new Error(`Unknown page ${pageId}`);
    const elements = this.elementsMap(page);
    const files = this.filesMap(page);
    const before = new Map(from.elements.map((el) => [el.id, el]));
    this.doc.transact(() => {
      const kept = new Set<string>();
      for (const el of to.elements) {
        kept.add(el.id);
        const prev = before.get(el.id);
        const changed = !prev || prev.version !== el.version || el.version === undefined;
        if (changed) elements.set(el.id, JSON.parse(JSON.stringify(el)) as SceneElement);
      }
      for (const id of before.keys()) if (!kept.has(id)) elements.delete(id);

      for (const [id, file] of Object.entries(to.files)) if (!files.has(id)) files.set(id, file);
      const dropped = Object.keys(from.files).filter((id) => !(id in to.files));
      if (dropped.length) {
        // An image another device placed may share the same file: keep files still in use.
        const used = new Set<unknown>();
        for (const el of elements.values()) used.add(el.fileId);
        for (const id of dropped) if (!used.has(id)) files.delete(id);
      }
    }, origin);
  }

  /** A cheap value that changes whenever the page's elements change (for thumbnail caching). */
  pageVersion(pageId: string): string {
    const page = this.getPage(pageId);
    if (!page) return '';
    let sum = 0;
    let count = 0;
    for (const el of this.elementsMap(page).values()) {
      sum += el.version ?? 0;
      count += 1;
    }
    return `${count}:${sum}:${this.filesMap(page).size}`;
  }

  /** Fires when a page's content changes from a source other than `ignoreOrigin`. */
  observePage(pageId: string, cb: () => void, ignoreOrigin: unknown = LOCAL_ORIGIN): () => void {
    const page = this.getPage(pageId);
    if (!page) return () => undefined;
    const handler = (_events: Y.YEvent<Y.AbstractType<unknown>>[], tx: Y.Transaction) => {
      if (tx.origin !== ignoreOrigin) cb();
    };
    page.observeDeep(handler);
    return () => page.unobserveDeep(handler);
  }

  /** Fires when pages are added, removed or reordered, from any source. */
  observePageOrder(cb: () => void): () => void {
    const handler = () => cb();
    this.pageOrder.observe(handler);
    return () => this.pageOrder.unobserve(handler);
  }

  /** Fires on any change to any page's content, from any source. */
  observeAllPages(cb: (pageIds: Set<string>) => void): () => void {
    const handler = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
      const ids = new Set<string>();
      for (const e of events) {
        const key = e.path[0];
        if (typeof key === 'string') ids.add(key);
        else if (e instanceof Y.YMapEvent) e.keysChanged.forEach((k) => ids.add(k));
      }
      if (ids.size) cb(ids);
    };
    this.pageData.observeDeep(handler);
    return () => this.pageData.unobserveDeep(handler);
  }
}
