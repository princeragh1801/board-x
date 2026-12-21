/**
 * Join codes and links for live boards. A code is 6 characters from an alphabet without the
 * look-alikes 0/O, 1/I/L, so it can be read off a panel from the back of the room and typed on a
 * phone without mistakes.
 */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export type LiveRole = 'host' | 'guest';

/** A live board this device is sharing (host) or has joined (guest). */
export interface LiveRoom {
  code: string;
  role: LiveRole;
  /** WebSocket address of the sync server */
  server: string;
}

export function generateCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return code;
}

/** Tidy what someone typed: capitals, no spaces or dashes. Returns null if it can't be a code. */
export function normalizeCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== CODE_LENGTH) return null;
  return [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

/** "K7P4QX" → "K7P 4QX", easier to read aloud and from a distance. */
export function formatCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** The sync server: set at build time with VITE_SYNC_URL, else port 1234 on the app's own host. */
export function defaultSyncServer(loc: Pick<Location, 'protocol' | 'hostname'> = location): string {
  const configured = import.meta.env.VITE_SYNC_URL as string | undefined;
  if (configured) return configured.replace(/\/$/, '');
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.hostname}:1234`;
}

/** The link (and QR code) students open to join. Names the server only if it isn't the default. */
export function joinLink(
  room: Pick<LiveRoom, 'code' | 'server'>,
  loc: Pick<Location, 'origin' | 'pathname' | 'protocol' | 'hostname'> = location,
): string {
  const url = new URL(loc.pathname, loc.origin);
  url.searchParams.set('join', room.code);
  if (room.server !== defaultSyncServer(loc)) url.searchParams.set('server', room.server);
  return url.toString();
}

/** Read a join link: `?join=CODE[&server=wss://…]`. */
export function parseJoinLink(
  search: string,
  loc: Pick<Location, 'protocol' | 'hostname'> = location,
): LiveRoom | null {
  const params = new URLSearchParams(search);
  const code = normalizeCode(params.get('join') ?? '');
  if (!code) return null;
  const server = params.get('server');
  const safe = server && /^wss?:\/\//.test(server) ? server : defaultSyncServer(loc);
  return { code, role: 'guest', server: safe };
}

const LIVE_KEY = 'boardx.live';

/** The live board survives a reload or restart, so a dropped panel picks up where it was. */
export function loadLiveRoom(): LiveRoom | null {
  try {
    const raw = JSON.parse(localStorage.getItem(LIVE_KEY) ?? 'null') as Partial<LiveRoom> | null;
    const code = normalizeCode(raw?.code ?? '');
    if (!code || (raw?.role !== 'host' && raw?.role !== 'guest') || !raw.server) return null;
    return { code, role: raw.role, server: raw.server };
  } catch {
    return null;
  }
}

export function saveLiveRoom(room: LiveRoom | null): void {
  if (room) localStorage.setItem(LIVE_KEY, JSON.stringify(room));
  else localStorage.removeItem(LIVE_KEY);
}

/** Where a joined board is kept on this device (separate from the device's own board). */
export function roomBoardId(code: string): string {
  return `boardx-room-${code}`;
}
