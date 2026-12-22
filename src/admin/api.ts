import { lessonServerUrl } from '../replay/share';
import { defaultSyncServer } from '../sync/room';

/** The admin console API lives on the sync server, under http(s). */
export function adminServerUrl(sync: string = defaultSyncServer()): string {
  return lessonServerUrl(sync);
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export interface ApiOptions {
  server?: string;
  token?: string | null;
  fetchFn?: typeof fetch;
}

/** Call the admin API; throws ApiError with the server's error code ("offline" with no network). */
export async function api<T = unknown>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown,
  { server = adminServerUrl(), token, fetchFn = fetch }: ApiOptions = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(`${server}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'server');
  return data as T;
}

// Shapes the console works with (see server/admin.ts) ---------------------------------------
export type OrgKind = 'school' | 'institute' | 'business';
export type Plan = 'school' | 'pro' | 'business';
export type SeatKind = 'panel' | 'user';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'owner' | 'schoolAdmin';
  schoolId?: string;
}
export interface SchoolSummary {
  id: string;
  name: string;
  kind: OrgKind;
  city: string;
  seats: number;
  panels: number;
  users: number;
}
export interface LicenceView {
  id: string;
  plan: Plan;
  kind: SeatKind;
  seats: number;
  used: number;
  active: boolean;
  validUntil: number;
}
export interface UserView {
  id: string;
  name: string;
  email: string;
  role: 'teacher' | 'admin';
  licenceId: string | null;
}
export interface PanelView {
  id: string;
  name: string;
  lastSeen: number | null;
  appVersion: string | null;
  licenceId: string | null;
}
export interface SchoolView {
  school: { id: string; name: string; kind: OrgKind; city: string };
  licences: LicenceView[];
  users: UserView[];
  panels: PanelView[];
  usage: {
    days: { day: string; minutes: number; lessons: number; boards: number }[];
    totals: { minutes: number; lessons: number; boards: number };
    panelsActive: number;
    panels: number;
  };
}
