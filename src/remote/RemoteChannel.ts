import * as Y from 'yjs';

/**
 * The private link between the board and the teacher's phone. It is its own small Yjs document,
 * synced through a secret room that students never see (their live room only carries the board).
 *
 *   board:  Y.Map   pages (page ids in order) and current (page id), written by the board
 *   thumbs: Y.Map   page id → { version, png } small previews, written by the board
 *   notes:  Y.Map   page id → text, the teacher's private notes (phone; kept on both devices)
 *   control: Y.Map  request: { page, at } a page change asked for by the phone
 *   inbox:  Y.Array photos sent from the phone, taken off by the board once placed
 */

export interface BoardInfo {
  pages: string[];
  current: string;
}

export interface Thumb {
  version: string;
  png: Uint8Array;
}

export interface Photo {
  id: string;
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** A page request older than this (by the board's clock) is stale and ignored. */
export const REQUEST_TTL_MS = 30_000;

export class RemoteChannel {
  readonly doc: Y.Doc;
  private readonly board: Y.Map<unknown>;
  private readonly thumbs: Y.Map<Thumb>;
  private readonly notes: Y.Map<string>;
  private readonly control: Y.Map<unknown>;
  private readonly inbox: Y.Array<Photo>;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.board = doc.getMap('board');
    this.thumbs = doc.getMap('thumbs');
    this.notes = doc.getMap('notes');
    this.control = doc.getMap('control');
    this.inbox = doc.getArray('inbox');
  }

  // --- written by the board ---------------------------------------------------------------

  /** Publish the page list and the page on screen (only writes what changed). */
  publishBoard(info: BoardInfo): void {
    const now = this.boardInfo();
    if (now && now.current === info.current && now.pages.join() === info.pages.join()) return;
    this.doc.transact(() => {
      this.board.set('pages', [...info.pages]);
      this.board.set('current', info.current);
      for (const id of Array.from(this.thumbs.keys())) {
        if (!info.pages.includes(id)) this.thumbs.delete(id);
      }
    });
  }

  thumbVersion(pageId: string): string | undefined {
    return this.thumbs.get(pageId)?.version;
  }

  setThumb(pageId: string, thumb: Thumb): void {
    this.thumbs.set(pageId, thumb);
  }

  /** The page the phone asked for, if the request is fresh; it is cleared once read. */
  takePageRequest(now: number = Date.now()): string | null {
    const req = this.control.get('request') as { page?: unknown; at?: unknown } | undefined;
    if (!req) return null;
    this.control.delete('request');
    const fresh = typeof req.at === 'number' && Math.abs(now - req.at) < REQUEST_TTL_MS;
    return fresh && typeof req.page === 'string' ? req.page : null;
  }

  /** Photos waiting to go on the board; they are removed from the inbox. */
  takePhotos(): Photo[] {
    const photos = this.inbox.toArray();
    if (photos.length) this.inbox.delete(0, photos.length);
    return photos;
  }

  // --- written by the phone ---------------------------------------------------------------

  requestPage(pageId: string, now: number = Date.now()): void {
    this.control.set('request', { page: pageId, at: now });
    // Show the change on the phone straight away; the board confirms it when it gets there.
    this.board.set('current', pageId);
  }

  setNote(pageId: string, text: string): void {
    if (text) this.notes.set(pageId, text);
    else this.notes.delete(pageId);
  }

  sendPhoto(photo: Photo): void {
    this.inbox.push([photo]);
  }

  // --- read by both -----------------------------------------------------------------------

  boardInfo(): BoardInfo | null {
    const pages = this.board.get('pages');
    const current = this.board.get('current');
    if (!Array.isArray(pages) || typeof current !== 'string') return null;
    return { pages: pages as string[], current };
  }

  thumb(pageId: string): Thumb | undefined {
    return this.thumbs.get(pageId);
  }

  note(pageId: string): string {
    return this.notes.get(pageId) ?? '';
  }

  pendingPhotos(): number {
    return this.inbox.length;
  }

  /** Any change at all (for the phone's screen). */
  onChange(cb: () => void): () => void {
    const handler = () => cb();
    this.doc.on('update', handler);
    return () => this.doc.off('update', handler);
  }

  /** Changes the board must act on: page requests and photos. */
  onRequests(cb: () => void): () => void {
    const handler = () => cb();
    this.control.observe(handler);
    this.inbox.observe(handler);
    return () => {
      this.control.unobserve(handler);
      this.inbox.unobserve(handler);
    };
  }
}
