import type { BoardSession } from '../board/BoardSession';
import type { CanvasEngine } from '../canvas/types';
import type { SyncConnection } from '../sync/SyncConnection';
import type { Photo, RemoteChannel } from './RemoteChannel';

export const REMOTE_THUMB_SIZE = 360;

export interface RemoteHostDeps {
  channel: RemoteChannel;
  session: BoardSession;
  engine: Pick<CanvasEngine, 'exportPng'>;
  /** Is the phone there? Previews are only made while it is (they cost the board some work). */
  sync: Pick<SyncConnection, 'getState' | 'subscribe'> | null;
  /** Put photos from the phone on the current page. */
  placePhotos: (files: File[]) => void;
  /** Wait after the last change before making previews, so drawing is never slowed down. */
  thumbDelay?: number;
}

export function photoToFile(photo: Photo): File {
  return new File([photo.bytes as BlobPart], photo.name, { type: photo.type });
}

/**
 * The board's side of the phone remote: publishes the page list, the page on screen and small
 * previews; goes to the page the phone asks for; places photos the phone sends.
 */
export class RemoteHost {
  private disposers: (() => void)[] = [];
  private thumbTimer: ReturnType<typeof setTimeout> | null = null;
  private rendering = false;
  private disposed = false;

  constructor(private readonly deps: RemoteHostDeps) {
    const { channel, session, sync } = deps;
    this.publish();
    this.handleRequests();
    this.disposers.push(
      session.subscribe(() => {
        this.publish();
        this.scheduleThumbs();
      }),
      channel.onRequests(() => this.handleRequests()),
    );
    const onStore = () => this.scheduleThumbs();
    session.store.doc.on('update', onStore);
    this.disposers.push(() => session.store.doc.off('update', onStore));
    if (sync) this.disposers.push(sync.subscribe(() => this.scheduleThumbs()));
    this.scheduleThumbs();
  }

  private publish(): void {
    const { pageIds, currentPageId } = this.deps.session.getState();
    this.deps.channel.publishBoard({ pages: pageIds, current: currentPageId });
  }

  private handleRequests(): void {
    const { channel, session, placePhotos } = this.deps;
    const page = channel.takePageRequest();
    if (page) {
      session.goToPage(page);
      this.publish(); // confirm (or correct, if the page was deleted meanwhile)
    }
    const photos = channel.takePhotos();
    if (photos.length) placePhotos(photos.map(photoToFile));
  }

  private phoneConnected(): boolean {
    const state = this.deps.sync?.getState();
    return !!state && state.status === 'live' && state.others > 0;
  }

  private scheduleThumbs(): void {
    if (this.thumbTimer) clearTimeout(this.thumbTimer);
    this.thumbTimer = setTimeout(() => void this.renderThumbs(), this.deps.thumbDelay ?? 800);
  }

  /** Make previews for pages that changed, the page on screen first, one at a time. */
  async renderThumbs(): Promise<void> {
    if (this.rendering || this.disposed || !this.phoneConnected()) return;
    this.rendering = true;
    try {
      const { channel, session, engine } = this.deps;
      const { pageIds, currentPageId } = session.getState();
      const order = [currentPageId, ...pageIds.filter((id) => id !== currentPageId)];
      for (const id of order) {
        if (this.disposed) return;
        const version = session.store.pageVersion(id);
        if (!version || channel.thumbVersion(id) === version) continue;
        const scene = session.store.getPageScene(id);
        let png = new Uint8Array(0); // blank page
        if (scene.elements.length) {
          try {
            const blob = await engine.exportPng(scene, { maxSize: REMOTE_THUMB_SIZE });
            png = new Uint8Array(await blob.arrayBuffer());
          } catch {
            continue; // try again on the next change
          }
        }
        if (!this.disposed) channel.setThumb(id, { version, png });
      }
    } finally {
      this.rendering = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.thumbTimer) clearTimeout(this.thumbTimer);
    this.disposers.forEach((d) => d());
    this.disposers = [];
  }
}
