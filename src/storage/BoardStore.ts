import * as Y from 'yjs';
import type { BoardScene, SceneElement } from '../canvas/types';

/**
 * Local-first board document, stored as a Yjs CRDT so it can later sync between devices without
 * conflicts (T19).
 *
 * Layout of the Y.Doc:
 *   pages: Y.Array<Y.Map>  — one map per page, in display order
 *     id: string
 *     elements: Y.Map<elementId, SceneElement JSON>
 *     files: Y.Map<fileId, file JSON>
 *   meta: Y.Map            — board-level settings (title, createdAt)
 *
 * Elements are keyed by id so concurrent edits to different elements merge cleanly.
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
  readonly pages: Y.Array<PageMap>;
  readonly meta: Y.Map<unknown>;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.pages = doc.getArray<PageMap>('pages');
    this.meta = doc.getMap('meta');
  }

  /** Make sure the board has at least one page (call after persistence has loaded). */
  ensureFirstPage(): string {
    if (this.pages.length === 0) {
      this.doc.transact(() => {
        this.pages.push([this.createPageMap()]);
        if (!this.meta.has('createdAt')) this.meta.set('createdAt', Date.now());
      }, LOCAL_ORIGIN);
    }
    return this.pageIds()[0];
  }

  createPageMap(id: string = newPageId()): PageMap {
    const page = new Y.Map<unknown>();
    page.set('id', id);
    page.set('elements', new Y.Map<SceneElement>());
    page.set('files', new Y.Map<unknown>());
    return page;
  }

  pageIds(): string[] {
    return this.pages.toArray().map((p) => p.get('id') as string);
  }

  pageIndex(pageId: string): number {
    return this.pageIds().indexOf(pageId);
  }

  getPage(pageId: string): PageMap | undefined {
    return this.pages.toArray().find((p) => p.get('id') === pageId);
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
}
