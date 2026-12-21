import { CODE_ALPHABET, defaultSyncServer } from '../sync/room';

/**
 * Pairing the teacher's phone. The board keeps a secret key; the phone gets it from a QR code.
 * The key names the private room (so it must stay secret, unlike the students' join code).
 */
export const REMOTE_KEY_LENGTH = 12;

export interface RemotePairing {
  key: string;
  server: string;
}

export function generateRemoteKey(random: () => number = Math.random): string {
  let key = '';
  for (let i = 0; i < REMOTE_KEY_LENGTH; i++) {
    key += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return key;
}

export function isRemoteKey(key: string): boolean {
  return key.length === REMOTE_KEY_LENGTH && [...key].every((c) => CODE_ALPHABET.includes(c));
}

/** The sync room for a pairing (never the same as a students' room: those are 6 characters). */
export function remoteRoom(key: string): string {
  return `R-${key}`;
}

export function remoteLink(
  pairing: RemotePairing,
  loc: Pick<Location, 'origin' | 'pathname' | 'protocol' | 'hostname'> = location,
): string {
  const url = new URL(loc.pathname, loc.origin);
  url.searchParams.set('remote', pairing.key);
  if (pairing.server !== defaultSyncServer(loc)) url.searchParams.set('server', pairing.server);
  return url.toString();
}

export function parseRemoteLink(
  search: string,
  loc: Pick<Location, 'protocol' | 'hostname'> = location,
): RemotePairing | null {
  const params = new URLSearchParams(search);
  const key = (params.get('remote') ?? '').toUpperCase();
  if (!isRemoteKey(key)) return null;
  const server = params.get('server');
  return { key, server: server && /^wss?:\/\//.test(server) ? server : defaultSyncServer(loc) };
}

const PAIRING_KEY = 'boardx.remote';

export function loadPairing(): RemotePairing | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PAIRING_KEY) ?? 'null') as Partial<RemotePairing>;
    if (!raw || !isRemoteKey(raw.key ?? '') || !raw.server) return null;
    return { key: raw.key!, server: raw.server };
  } catch {
    return null;
  }
}

export function savePairing(pairing: RemotePairing | null): void {
  if (pairing) localStorage.setItem(PAIRING_KEY, JSON.stringify(pairing));
  else localStorage.removeItem(PAIRING_KEY);
}
