import { WebsocketProvider } from 'y-websocket';
import type * as Y from 'yjs';
import type { LiveRoom } from './room';

export type SyncStatus = 'connecting' | 'live' | 'offline';

export interface SyncState {
  status: SyncStatus;
  /** Other devices on the board right now */
  others: number;
}

export interface SyncConnectionOptions {
  /** For Node (tests): a WebSocket implementation */
  WebSocketPolyfill?: unknown;
  /** Also sync tabs of the same browser directly (default true) */
  broadcastChannel?: boolean;
}

/**
 * Keeps one board document in step with everyone else in a room through the sync server. It
 * reconnects by itself after the network drops; edits made offline are kept locally and merged
 * on reconnect (that's what the Yjs sync handshake does).
 */
export class SyncConnection {
  readonly provider: WebsocketProvider;
  /** Resolves after the first full exchange with the server */
  readonly whenSynced: Promise<void>;
  private state: SyncState = { status: 'connecting', others: 0 };
  private listeners = new Set<() => void>();
  private wasLive = false;
  /**
   * The browser knows at once when the device loses its network; a dead socket otherwise looks
   * open for up to 30 s. Close it straight away (edits keep being saved locally), and reconnect
   * as soon as the network is back instead of waiting out the retry back-off.
   */
  private onBrowserOffline = () => this.provider.disconnect();
  private onBrowserOnline = () => {
    if (!this.provider.wsconnected) this.provider.connect();
  };

  constructor(doc: Y.Doc, room: LiveRoom, opts: SyncConnectionOptions = {}) {
    this.provider = new WebsocketProvider(room.server, room.code, doc, {
      WebSocketPolyfill: opts.WebSocketPolyfill as typeof WebSocket | undefined,
      disableBc: opts.broadcastChannel === false,
      maxBackoffTime: 4000,
    });
    this.provider.awareness.setLocalStateField('role', room.role);
    this.whenSynced = new Promise((resolve) => {
      if (this.provider.synced) resolve();
      else this.provider.once('sync', () => resolve());
    });
    this.provider.on('status', () => this.update());
    this.provider.on('sync', () => this.update());
    this.provider.on('connection-close', () => this.update());
    this.provider.awareness.on('change', () => this.update());
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onBrowserOnline);
      window.addEventListener('offline', this.onBrowserOffline);
    }
  }

  /**
   * `connecting` until the first exchange with the server, then `live` while connected and in
   * step, and `offline` whenever the connection is lost (it keeps retrying).
   */
  private update(): void {
    const { wsconnected, synced, awareness } = this.provider;
    if (wsconnected && synced) this.wasLive = true;
    const status: SyncStatus =
      wsconnected && synced ? 'live' : this.wasLive ? 'offline' : 'connecting';
    const others = status === 'live' ? Math.max(0, awareness.getStates().size - 1) : 0;
    if (status === this.state.status && others === this.state.others) return;
    this.state = { status, others };
    this.listeners.forEach((l) => l());
  }

  getState(): SyncState {
    return this.state;
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onBrowserOnline);
      window.removeEventListener('offline', this.onBrowserOffline);
    }
    this.listeners.clear();
    this.provider.destroy();
  }
}
