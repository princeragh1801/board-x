import { useCallback, useState } from 'react';
import {
  defaultSyncServer,
  generateCode,
  loadLiveRoom,
  parseJoinLink,
  saveLiveRoom,
  type LiveRoom,
} from './room';

/**
 * Which live room this device is in. A join link (`?join=CODE`) wins over the remembered room;
 * the parameter is then removed from the address so a reload doesn't re-join after leaving.
 */
function initialRoom(): LiveRoom | null {
  const fromLink = parseJoinLink(location.search);
  if (fromLink) {
    const url = new URL(location.href);
    url.searchParams.delete('join');
    url.searchParams.delete('server');
    history.replaceState(history.state, '', url);
    saveLiveRoom(fromLink);
    return fromLink;
  }
  return loadLiveRoom();
}

export function useLiveRoom() {
  const [live, setLive] = useState<LiveRoom | null>(initialRoom);
  const change = useCallback((room: LiveRoom | null) => {
    saveLiveRoom(room);
    setLive(room);
  }, []);

  /** Start sharing this device's board (or keep the room already open). */
  const share = useCallback((): LiveRoom => {
    if (live?.role === 'host') return live;
    const room: LiveRoom = { code: generateCode(), role: 'host', server: defaultSyncServer() };
    change(room);
    return room;
  }, [live, change]);

  const join = useCallback(
    (code: string) => change({ code, role: 'guest', server: defaultSyncServer() }),
    [change],
  );

  const leave = useCallback(() => change(null), [change]);

  return { live, share, join, leave };
}
