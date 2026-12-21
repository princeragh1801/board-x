import { useCallback, useEffect, useState } from 'react';
import type { BoardSession } from '../board/BoardSession';
import type { CanvasEngine } from '../canvas/types';
import { persistToIndexedDb } from '../storage/persistence';
import { SyncConnection } from '../sync/SyncConnection';
import { defaultSyncServer } from '../sync/room';
import { RemoteChannel } from './RemoteChannel';
import { RemoteHost } from './RemoteHost';
import {
  generateRemoteKey,
  loadPairing,
  remoteRoom,
  savePairing,
  type RemotePairing,
} from './pairing';

/** Where the board keeps its side of the remote (notes survive re-pairing). */
export const PRIVATE_DOC_ID = 'boardx-private';

/**
 * The phone remote on the board: on while paired (remembered across restarts), connected to the
 * private room, and wired to the current board session.
 */
export function useRemoteHost(
  engine: CanvasEngine | null,
  session: BoardSession | null,
  placePhotos: (files: File[]) => void,
) {
  const [pairing, setPairing] = useState<RemotePairing | null>(loadPairing);
  const [link, setLink] = useState<{ channel: RemoteChannel; sync: SyncConnection } | null>(null);

  const key = pairing?.key;
  const server = pairing?.server;
  useEffect(() => {
    if (!key || !server) return;
    const channel = new RemoteChannel();
    const persistence = persistToIndexedDb(channel.doc, PRIVATE_DOC_ID);
    const sync = new SyncConnection(channel.doc, { code: remoteRoom(key), role: 'host', server });
    // The connection lives as long as the pairing; React state just exposes it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLink({ channel, sync });
    return () => {
      sync.destroy();
      void persistence.destroy();
      setLink(null);
    };
  }, [key, server]);

  useEffect(() => {
    if (!link || !session || !engine) return;
    const host = new RemoteHost({ ...link, session, engine, placePhotos });
    return () => host.dispose();
  }, [link, session, engine, placePhotos]);

  const change = useCallback((next: RemotePairing | null) => {
    savePairing(next);
    setPairing(next);
  }, []);

  /** Turn the remote on (keeps the existing pairing). */
  const pair = useCallback(() => {
    if (!pairing) change({ key: generateRemoteKey(), server: defaultSyncServer() });
  }, [pairing, change]);

  /** A new secret: phones paired with the old one lose control. */
  const renew = useCallback(
    () => change({ key: generateRemoteKey(), server: pairing?.server ?? defaultSyncServer() }),
    [pairing, change],
  );

  const unpair = useCallback(() => change(null), [change]);

  return { pairing, sync: link?.sync ?? null, pair, renew, unpair };
}
