import { api, adminServerUrl, type ApiOptions } from './api';

/**
 * This board as a panel of a school (T39): enrolled once with a code from the admin console, it
 * reports usage counts now and then so the school sees its panel fleet. Only counts are sent:
 * minutes the app was open, lessons recorded and boards opened — never board content.
 */

const LINK_KEY = 'boardx.panel';
const USAGE_KEY = 'boardx.panel.usage';
export const HEARTBEAT_MS = 15 * 60 * 1000;

export interface PanelLink {
  token: string;
  server: string;
  school: string;
  name: string;
  licensed: boolean;
  /** ms since epoch of the last report the server answered */
  lastReport: number | null;
}

export interface PendingUsage {
  minutes: number;
  lessons: number;
  boards: number;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: try again next time
  }
}

const listeners = new Set<() => void>();
export function onPanelLinkChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const changed = () => listeners.forEach((l) => l());

export function getPanelLink(): PanelLink | null {
  return read<PanelLink>(LINK_KEY);
}

export function forgetPanelLink(): void {
  write(LINK_KEY, null);
  write(USAGE_KEY, null);
  changed();
}

export function pendingUsage(): PendingUsage {
  return { minutes: 0, lessons: 0, boards: 0, ...read<PendingUsage>(USAGE_KEY) };
}

/** Count something to report next time (only while this board is a school's panel) */
export function countUsage(kind: keyof PendingUsage, n = 1): void {
  if (!getPanelLink()) return;
  const u = pendingUsage();
  u[kind] += n;
  write(USAGE_KEY, u);
}

/** Enrol with the code shown in the admin console. */
export async function enrolPanel(
  code: string,
  name: string,
  opts: ApiOptions = {},
): Promise<PanelLink> {
  const server = opts.server ?? adminServerUrl();
  const r = await api<{ token: string; school: string; licensed: boolean }>(
    'POST',
    '/panels/enrol',
    { code, name },
    { ...opts, server },
  );
  const link: PanelLink = {
    token: r.token,
    server,
    school: r.school,
    name,
    licensed: r.licensed,
    lastReport: null,
  };
  write(LINK_KEY, link);
  write(USAGE_KEY, null);
  changed();
  return link;
}

/**
 * Report the counts since the last report. Counts stay on the device until the server has them
 * (offline days are reported later). A panel the school removed forgets its link.
 */
export async function reportUsage(
  appVersion: string,
  now: number = Date.now(),
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  const link = getPanelLink();
  if (!link) return false;
  const usage = pendingUsage();
  try {
    const r = await api<{ school: string; licensed: boolean }>(
      'POST',
      '/panels/heartbeat',
      { token: link.token, appVersion, usage },
      { server: link.server, fetchFn },
    );
    // Counts made while the report was on its way stay for next time
    const after = pendingUsage();
    write(USAGE_KEY, {
      minutes: after.minutes - usage.minutes,
      lessons: after.lessons - usage.lessons,
      boards: after.boards - usage.boards,
    });
    write(LINK_KEY, { ...link, school: r.school, licensed: r.licensed, lastReport: now });
    changed();
    return true;
  } catch (e) {
    if ((e as { code?: string }).code === 'not-enrolled') forgetPanelLink();
    return false;
  }
}
