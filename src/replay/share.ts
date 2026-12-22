import { defaultSyncServer } from '../sync/room';

/** Shared lessons live on the sync server, under http(s) instead of ws(s). */
export function lessonServerUrl(syncServer: string): string {
  return syncServer.replace(/^ws(s?):\/\//, 'http$1://').replace(/\/$/, '');
}

const SHARE_ID = /^[a-z0-9]{12}$/;

/** Upload a packed lesson; returns its share id. */
export async function uploadLesson(
  data: Uint8Array,
  server: string = defaultSyncServer(),
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchFn(`${lessonServerUrl(server)}/lessons`, {
    method: 'POST',
    headers: { 'content-type': 'application/zip' },
    body: data as BodyInit,
  });
  if (!res.ok) throw new Error(`upload failed: ${res.status}`);
  const { id } = (await res.json()) as { id?: string };
  if (!id || !SHARE_ID.test(id)) throw new Error('bad reply');
  return id;
}

export async function downloadLesson(
  id: string,
  server: string = defaultSyncServer(),
  fetchFn: typeof fetch = fetch,
): Promise<Uint8Array> {
  const res = await fetchFn(`${lessonServerUrl(server)}/lessons/${id}`);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** The link (and QR code) students open to watch a lesson. */
export function lessonLink(
  id: string,
  server: string,
  loc: Pick<Location, 'origin' | 'pathname' | 'protocol' | 'hostname'> = location,
): string {
  const url = new URL(loc.pathname, loc.origin);
  url.searchParams.set('lesson', id);
  if (server !== defaultSyncServer(loc)) url.searchParams.set('server', server);
  return url.toString();
}

export function parseLessonLink(
  search: string,
  loc: Pick<Location, 'protocol' | 'hostname'> = location,
): { id: string; server: string } | null {
  const params = new URLSearchParams(search);
  const id = params.get('lesson') ?? '';
  if (!SHARE_ID.test(id)) return null;
  const server = params.get('server');
  return { id, server: server && /^wss?:\/\//.test(server) ? server : defaultSyncServer(loc) };
}
