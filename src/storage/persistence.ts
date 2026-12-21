import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';

export const DEFAULT_BOARD_ID = 'boardx-default';

export interface Persistence {
  /** Resolves once the stored document has been loaded into the Y.Doc */
  ready: Promise<void>;
  destroy(): Promise<void>;
}

/**
 * Persist a Y.Doc to IndexedDB. Every update is written automatically, so the board auto-saves on
 * each change and works without a network connection.
 */
export function persistToIndexedDb(doc: Y.Doc, boardId: string = DEFAULT_BOARD_ID): Persistence {
  const provider = new IndexeddbPersistence(boardId, doc);
  return {
    ready: provider.whenSynced.then(() => undefined),
    destroy: () => provider.destroy(),
  };
}
