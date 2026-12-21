import { useEffect, useState } from 'react';
import { EMPTY_SCENE, type CanvasEngine } from '../canvas/types';
import { BoardStore } from '../storage/BoardStore';
import { persistToIndexedDb, DEFAULT_BOARD_ID } from '../storage/persistence';
import { SyncConnection } from '../sync/SyncConnection';
import { roomBoardId, type LiveRoom } from '../sync/room';
import { BoardSession } from './BoardSession';

/**
 * Opens the board stored on this device and keeps it in step with the canvas. With a live room,
 * the board is also synced with everyone else in it: a host shares its own board; a guest gets a
 * separate copy of the room's board (kept on the device, so it opens offline later too).
 */
export function useBoardSession(engine: CanvasEngine | null, live: LiveRoom | null = null) {
  const boardId = live?.role === 'guest' ? roomBoardId(live.code) : DEFAULT_BOARD_ID;
  const [store, setStore] = useState<BoardStore | null>(null);
  const [session, setSession] = useState<BoardSession | null>(null);
  const [sync, setSync] = useState<SyncConnection | null>(null);
  // A guest waits for the room's board before showing it: starting its own blank first page
  // would add a stray page to everyone's board.
  const [roomReady, setRoomReady] = useState(false);

  useEffect(() => {
    const s = new BoardStore();
    const persistence = persistToIndexedDb(s.doc, boardId);
    let cancelled = false;
    persistence.ready.then(() => {
      if (!cancelled) setStore(s);
    });
    return () => {
      cancelled = true;
      setStore(null);
      void persistence.destroy();
    };
  }, [boardId]);

  const code = live?.code;
  const role = live?.role;
  const server = live?.server;
  useEffect(() => {
    if (!store || !code || !role || !server) return;
    const conn = new SyncConnection(store.doc, { code, role, server });
    let cancelled = false;
    // The connection lives as long as this store and room; React state just exposes it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSync(conn);
    if (store.pageCount() > 0) setRoomReady(true);
    else void conn.whenSynced.then(() => !cancelled && setRoomReady(true));
    return () => {
      cancelled = true;
      conn.destroy();
      setSync(null);
      setRoomReady(false);
    };
  }, [store, code, role, server]);

  const waiting = role === 'guest' && !roomReady;
  useEffect(() => {
    if (!store || !engine || waiting) return;
    const s = new BoardSession(store, engine);
    // The session subscribes to the engine and store, so it must be created in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSession(s);
    const flush = () => s.flush();
    const onVisibility = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
      s.dispose();
      // Clear the canvas (everything is saved by now) so the next board, e.g. after leaving a
      // live board, doesn't take the old board's ink for something drawn before it loaded.
      engine.loadScene(EMPTY_SCENE);
      setSession(null);
    };
  }, [store, engine, waiting]);

  return { session, sync, joining: waiting && !!store };
}
