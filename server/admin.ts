/**
 * Admin console API (T39): schools, licences, users, the panel fleet and usage counts.
 *
 * - The BoardX owner (or a reseller) adds schools and gives them licences: seats for panels or
 *   for users, valid until a date.
 * - A school admin assigns the seats to the school's teachers and panels, and enrols panels with
 *   a short code typed on the panel.
 * - Panels report only counts (minutes open, lessons recorded, boards opened) — never board
 *   content, names of pupils or recordings.
 *
 * Data is one JSON file, written atomically. Passwords are hashed with scrypt. The first owner
 * account is made with a one-time setup code printed on the server console.
 */
import type http from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type OrgKind = 'school' | 'institute' | 'business';
export type Plan = 'school' | 'pro' | 'business';
export type SeatKind = 'panel' | 'user';
export type AdminRole = 'owner' | 'schoolAdmin';

export interface Admin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  /** A school admin's school */
  schoolId?: string;
  salt: string;
  hash: string;
}
export interface School {
  id: string;
  name: string;
  kind: OrgKind;
  city: string;
  createdAt: number;
}
export interface Licence {
  id: string;
  schoolId: string;
  plan: Plan;
  kind: SeatKind;
  seats: number;
  /** ms since epoch; the licence ends at the end of that day */
  validUntil: number;
  createdAt: number;
}
export interface User {
  id: string;
  schoolId: string;
  name: string;
  email: string;
  role: 'teacher' | 'admin';
  licenceId: string | null;
}
export interface Panel {
  id: string;
  schoolId: string;
  name: string;
  /** Hash of the panel's secret token */
  tokenHash: string;
  enrolledAt: number;
  lastSeen: number | null;
  appVersion: string | null;
  licenceId: string | null;
}
export interface Usage {
  minutes: number;
  lessons: number;
  boards: number;
}
interface EnrolCode {
  code: string;
  schoolId: string;
  expires: number;
}
interface Session {
  token: string;
  adminId: string;
  expires: number;
}
export interface AdminData {
  admins: Admin[];
  schools: School[];
  licences: Licence[];
  users: User[];
  panels: Panel[];
  /** schoolId → day (YYYY-MM-DD) → counts */
  usage: Record<string, Record<string, Usage>>;
  enrolCodes: EnrolCode[];
  sessions: Session[];
}

const EMPTY: AdminData = {
  admins: [],
  schools: [],
  licences: [],
  users: [],
  panels: [],
  usage: {},
  enrolCodes: [],
  sessions: [],
};

const SESSION_MS = 12 * 60 * 60 * 1000;
const ENROL_CODE_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Letters that can't be mistaken for each other when typed on a panel */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;
const secret = () => randomBytes(24).toString('base64url');
const code = (n: number) =>
  Array.from(randomBytes(n), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
const sha = (s: string) => scryptSync(s, 'boardx-panel', 32).toString('hex');

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

export function checkPassword(password: string, admin: Pick<Admin, 'salt' | 'hash'>): boolean {
  const { hash } = hashPassword(password, admin.salt);
  return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(admin.hash, 'hex'));
}

export const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** A licence still counts until the end of its last day */
export const licenceActive = (l: Licence, now: number) => now < l.validUntil + DAY_MS;

export class AdminError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Seats taken on a licence */
export function seatsUsed(data: AdminData, licenceId: string): number {
  return (
    data.users.filter((u) => u.licenceId === licenceId).length +
    data.panels.filter((p) => p.licenceId === licenceId).length
  );
}

/** The data store: one JSON file, changes applied one at a time. */
export class AdminStore {
  private data: AdminData = structuredClone(EMPTY);
  private queue: Promise<unknown>;
  private readonly file: string;
  private readonly dir: string;
  private readonly now: () => number;

  // Plain fields (no parameter properties): the server runs with Node's type stripping
  constructor(dir: string, now: () => number = Date.now) {
    this.dir = dir;
    this.now = now;
    this.file = join(dir, 'admin.json');
    this.queue = this.load();
  }

  private async load(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    try {
      this.data = { ...structuredClone(EMPTY), ...JSON.parse(await readFile(this.file, 'utf8')) };
    } catch {
      this.data = structuredClone(EMPTY);
    }
  }

  get ready(): Promise<unknown> {
    return this.queue;
  }

  /** Read the data (after pending changes) */
  async read<T>(fn: (d: AdminData) => T): Promise<T> {
    await this.queue;
    return fn(this.data);
  }

  /** Change the data and save it; a thrown error changes nothing */
  change<T>(fn: (d: AdminData, now: number) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const draft = structuredClone(this.data);
      const result = fn(draft, this.now());
      const tmp = `${this.file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(draft));
      await rename(tmp, this.file);
      this.data = draft;
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

// What admins see (no hashes or tokens) ----------------------------------------------------
const publicAdmin = ({ id, email, name, role, schoolId }: Admin) => ({
  id,
  email,
  name,
  role,
  schoolId,
});
const publicPanel = ({ tokenHash: _t, ...p }: Panel) => p;

/** Usage for the last `days` days, newest last */
export function usageSummary(data: AdminData, schoolId: string, now: number, days = 30) {
  const byDay = data.usage[schoolId] ?? {};
  const out: (Usage & { day: string })[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(now - i * DAY_MS);
    const u = byDay[day];
    out.push({ day, minutes: u?.minutes ?? 0, lessons: u?.lessons ?? 0, boards: u?.boards ?? 0 });
  }
  const panels = data.panels.filter((p) => p.schoolId === schoolId);
  return {
    days: out,
    totals: out.reduce(
      (t, d) => ({
        minutes: t.minutes + d.minutes,
        lessons: t.lessons + d.lessons,
        boards: t.boards + d.boards,
      }),
      { minutes: 0, lessons: 0, boards: 0 },
    ),
    panelsActive: panels.filter((p) => p.lastSeen && now - p.lastSeen < 7 * DAY_MS).length,
    panels: panels.length,
  };
}

function schoolView(data: AdminData, schoolId: string, now: number) {
  const school = data.schools.find((s) => s.id === schoolId);
  if (!school) throw new AdminError(404, 'no-school');
  return {
    school,
    licences: data.licences
      .filter((l) => l.schoolId === schoolId)
      .map((l) => ({ ...l, used: seatsUsed(data, l.id), active: licenceActive(l, now) })),
    users: data.users.filter((u) => u.schoolId === schoolId),
    panels: data.panels.filter((p) => p.schoolId === schoolId).map(publicPanel),
    admins: data.admins.filter((a) => a.schoolId === schoolId).map(publicAdmin),
    usage: usageSummary(data, schoolId, now),
  };
}

// Input checks ------------------------------------------------------------------------------
const text = (v: unknown, max = 120): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new AdminError(400, 'bad-input');
  return v.trim();
};
const email = (v: unknown): string => {
  const e = text(v, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new AdminError(400, 'bad-email');
  return e;
};
const password = (v: unknown): string => {
  if (typeof v !== 'string' || v.length < 10 || v.length > 200) {
    throw new AdminError(400, 'weak-password');
  }
  return v;
};
function oneOf<T extends string>(v: unknown, values: readonly T[]): T {
  if (!values.includes(v as T)) throw new AdminError(400, 'bad-input');
  return v as T;
}
const whole = (v: unknown, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new AdminError(400, 'bad-input');
  }
  return v;
};
const date = (v: unknown): number => {
  const ms = typeof v === 'string' ? Date.parse(v) : NaN;
  if (!Number.isFinite(ms)) throw new AdminError(400, 'bad-input');
  return ms;
};

// HTTP --------------------------------------------------------------------------------------
function cors(res: http.ServerResponse) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type, authorization');
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req: http.IncomingMessage, max = 64 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > max) {
        reject(new AdminError(413, 'too-large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        resolve(body && typeof body === 'object' ? body : {});
      } catch {
        reject(new AdminError(400, 'bad-json'));
      }
    });
    req.on('error', reject);
  });
}

export interface AdminApiOptions {
  dir: string;
  now?: () => number;
  /** Told the one-time setup code while there is no owner account yet */
  onSetupCode?: (code: string) => void;
  /** Use this setup code instead of a random one (tests and scripted installs) */
  setupCode?: string;
}

const PREFIX = /^\/(?:sync\/)?(admin|panels)(\/.*)?$/;

/** Handles /admin/* and /panels/* requests; returns false for any other path. */
export function createAdminApi({
  dir,
  now = Date.now,
  onSetupCode,
  setupCode: fixedCode,
}: AdminApiOptions) {
  const store = new AdminStore(dir, now);
  let setupCode: string | null = null;
  void store.read((d) => {
    if (!d.admins.some((a) => a.role === 'owner')) {
      setupCode = fixedCode?.toUpperCase() || code(8);
      onSetupCode?.(setupCode);
    }
  });
  /** Failed logins per email: [count, first failure time] */
  const failures = new Map<string, [number, number]>();

  async function auth(req: http.IncomingMessage): Promise<Admin> {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new AdminError(401, 'login');
    return store.read((d) => {
      const s = d.sessions.find((x) => x.token === token && x.expires > now());
      const admin = s && d.admins.find((a) => a.id === s.adminId);
      if (!admin) throw new AdminError(401, 'login');
      return admin;
    });
  }

  /** Owners see every school; a school admin only their own */
  const canSee = (admin: Admin, schoolId: string) =>
    admin.role === 'owner' || admin.schoolId === schoolId;
  const ownerOnly = (admin: Admin) => {
    if (admin.role !== 'owner') throw new AdminError(403, 'forbidden');
  };

  function newSession(d: AdminData, adminId: string, at: number): string {
    const token = secret();
    d.sessions = d.sessions.filter((s) => s.expires > at);
    d.sessions.push({ token, adminId, expires: at + SESSION_MS });
    return token;
  }

  async function route(method: string, path: string[], req: http.IncomingMessage) {
    const [area, ...rest] = path;
    const body = method === 'POST' ? await readJson(req) : {};

    // Panels (no admin login: they use their own token) ----------------------------------
    if (area === 'panels') {
      if (method === 'POST' && rest[0] === 'enrol') {
        const typed = text(body.code, 20)
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '');
        const name = text(body.name, 80);
        return store.change((d, at) => {
          const c = d.enrolCodes.find((x) => x.code === typed && x.expires > at);
          if (!c) throw new AdminError(404, 'bad-code');
          const token = secret();
          const panel: Panel = {
            id: newId('pnl'),
            schoolId: c.schoolId,
            name,
            tokenHash: sha(token),
            enrolledAt: at,
            lastSeen: at,
            appVersion: null,
            licenceId: null,
          };
          // A free panel seat is given straight away, if the school has one
          const seat = d.licences.find(
            (l) =>
              l.schoolId === c.schoolId &&
              l.kind === 'panel' &&
              licenceActive(l, at) &&
              seatsUsed(d, l.id) < l.seats,
          );
          panel.licenceId = seat?.id ?? null;
          d.panels.push(panel);
          const school = d.schools.find((s) => s.id === c.schoolId)!;
          return { panelId: panel.id, token, school: school.name, licensed: !!seat };
        });
      }
      if (method === 'POST' && rest[0] === 'heartbeat') {
        const hash = sha(text(body.token, 100));
        const usage = (body.usage ?? {}) as Record<string, unknown>;
        const count = (v: unknown, max: number) =>
          typeof v === 'number' && Number.isFinite(v)
            ? Math.max(0, Math.min(max, Math.round(v)))
            : 0;
        return store.change((d, at) => {
          const panel = d.panels.find((p) => p.tokenHash === hash);
          if (!panel) throw new AdminError(404, 'not-enrolled');
          panel.lastSeen = at;
          panel.appVersion =
            typeof body.appVersion === 'string' ? body.appVersion.slice(0, 40) : null;
          const day = dayKey(at);
          const school = (d.usage[panel.schoolId] ??= {});
          const u = (school[day] ??= { minutes: 0, lessons: 0, boards: 0 });
          // Counts since the last report; a day holds at most 24 h per panel
          u.minutes += count(usage.minutes, 24 * 60);
          u.lessons += count(usage.lessons, 500);
          u.boards += count(usage.boards, 500);
          const l = d.licences.find((x) => x.id === panel.licenceId);
          const s = d.schools.find((x) => x.id === panel.schoolId);
          return {
            school: s?.name ?? '',
            licensed: !!l && licenceActive(l, at),
            plan: l?.plan ?? null,
            validUntil: l?.validUntil ?? null,
          };
        });
      }
      throw new AdminError(404, 'not-found');
    }

    // Setup and login ----------------------------------------------------------------------
    if (rest[0] === 'status' && method === 'GET') {
      return store.read((d) => ({ setup: !d.admins.some((a) => a.role === 'owner') }));
    }
    if (rest[0] === 'setup' && method === 'POST') {
      const typed = text(body.code, 20).toUpperCase();
      const e = email(body.email);
      const name = text(body.name);
      const pw = password(body.password);
      return store.change((d, at) => {
        if (d.admins.some((a) => a.role === 'owner')) throw new AdminError(409, 'already-set-up');
        if (!setupCode || typed !== setupCode) throw new AdminError(403, 'bad-code');
        const admin: Admin = {
          id: newId('adm'),
          email: e,
          name,
          role: 'owner',
          ...hashPassword(pw),
        };
        d.admins.push(admin);
        setupCode = null;
        return { token: newSession(d, admin.id, at), admin: publicAdmin(admin) };
      });
    }
    if (rest[0] === 'login' && method === 'POST') {
      const e = email(body.email);
      const pw = typeof body.password === 'string' ? body.password : '';
      const f = failures.get(e);
      if (f && f[0] >= 5 && now() - f[1] < 60_000) throw new AdminError(429, 'slow-down');
      const admin = await store.read((d) => d.admins.find((a) => a.email === e));
      if (!admin || !checkPassword(pw, admin)) {
        const prev = f && now() - f[1] < 60_000 ? f : [0, now()];
        failures.set(e, [prev[0] + 1, prev[1]]);
        throw new AdminError(401, 'bad-login');
      }
      failures.delete(e);
      return store.change((d, at) => ({
        token: newSession(d, admin.id, at),
        admin: publicAdmin(admin),
      }));
    }

    // Everything else needs a login --------------------------------------------------------
    const admin = await auth(req);
    if (rest[0] === 'logout' && method === 'POST') {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')![1];
      return store.change((d) => {
        d.sessions = d.sessions.filter((s) => s.token !== token);
        return { ok: true };
      });
    }
    if (rest[0] === 'me' && method === 'GET') return publicAdmin(admin);

    if (rest[0] !== 'schools') throw new AdminError(404, 'not-found');
    const [, schoolId, part, partId] = rest;

    if (!schoolId) {
      if (method === 'GET') {
        return store.read((d) =>
          d.schools
            .filter((s) => canSee(admin, s.id))
            .map((s) => ({
              ...s,
              seats: d.licences
                .filter((l) => l.schoolId === s.id && licenceActive(l, now()))
                .reduce((n, l) => n + l.seats, 0),
              panels: d.panels.filter((p) => p.schoolId === s.id).length,
              users: d.users.filter((u) => u.schoolId === s.id).length,
            })),
        );
      }
      if (method === 'POST') {
        ownerOnly(admin);
        const school: Omit<School, 'createdAt'> = {
          id: newId('sch'),
          name: text(body.name),
          kind: oneOf(body.kind, ['school', 'institute', 'business'] as const),
          city: typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '',
        };
        return store.change((d, at) => {
          if (d.schools.some((s) => s.name.toLowerCase() === school.name.toLowerCase())) {
            throw new AdminError(409, 'school-exists');
          }
          d.schools.push({ ...school, createdAt: at });
          return school;
        });
      }
      throw new AdminError(405, 'method');
    }

    if (!canSee(admin, schoolId)) throw new AdminError(403, 'forbidden');
    const exists = (d: AdminData) => {
      if (!d.schools.some((s) => s.id === schoolId)) throw new AdminError(404, 'no-school');
    };

    if (!part && method === 'GET') return store.read((d) => schoolView(d, schoolId, now()));

    if (part === 'licences' && method === 'POST') {
      ownerOnly(admin);
      const licence = {
        plan: oneOf(body.plan, ['school', 'pro', 'business'] as const),
        kind: oneOf(body.kind, ['panel', 'user'] as const),
        seats: whole(body.seats, 1, 100_000),
        validUntil: date(body.validUntil),
      };
      return store.change((d, at) => {
        exists(d);
        if (licence.validUntil < at - DAY_MS) throw new AdminError(400, 'in-the-past');
        const l: Licence = { id: newId('lic'), schoolId, createdAt: at, ...licence };
        d.licences.push(l);
        return l;
      });
    }
    if (part === 'licences' && partId && method === 'DELETE') {
      ownerOnly(admin);
      return store.change((d) => {
        d.licences = d.licences.filter((l) => !(l.id === partId && l.schoolId === schoolId));
        for (const x of [...d.users, ...d.panels]) if (x.licenceId === partId) x.licenceId = null;
        return { ok: true };
      });
    }

    if (part === 'users' && method === 'POST') {
      const user = {
        name: text(body.name),
        email: email(body.email),
        role: oneOf(body.role ?? 'teacher', ['teacher', 'admin'] as const),
      };
      const pw = user.role === 'admin' ? password(body.password) : null;
      return store.change((d) => {
        exists(d);
        if (d.users.some((u) => u.schoolId === schoolId && u.email === user.email)) {
          throw new AdminError(409, 'user-exists');
        }
        if (pw && d.admins.some((a) => a.email === user.email)) {
          throw new AdminError(409, 'user-exists');
        }
        const u: User = { id: newId('usr'), schoolId, licenceId: null, ...user };
        d.users.push(u);
        // A school admin can log in to the console for this school
        if (pw) {
          d.admins.push({
            id: newId('adm'),
            email: user.email,
            name: user.name,
            role: 'schoolAdmin',
            schoolId,
            ...hashPassword(pw),
          });
        }
        return u;
      });
    }
    if (part === 'users' && partId && method === 'DELETE') {
      return store.change((d) => {
        const u = d.users.find((x) => x.id === partId && x.schoolId === schoolId);
        if (!u) throw new AdminError(404, 'not-found');
        d.users = d.users.filter((x) => x !== u);
        d.admins = d.admins.filter(
          (a) => !(a.role === 'schoolAdmin' && a.schoolId === schoolId && a.email === u.email),
        );
        return { ok: true };
      });
    }

    if (part === 'panels' && partId === 'code' && method === 'POST') {
      return store.change((d, at) => {
        exists(d);
        d.enrolCodes = d.enrolCodes.filter((c) => c.expires > at);
        const c = { code: code(6), schoolId, expires: at + ENROL_CODE_MS };
        d.enrolCodes.push(c);
        return { code: c.code, expires: c.expires };
      });
    }
    if (part === 'panels' && partId && method === 'DELETE') {
      return store.change((d) => {
        d.panels = d.panels.filter((p) => !(p.id === partId && p.schoolId === schoolId));
        return { ok: true };
      });
    }

    if (part === 'assign' && method === 'POST') {
      const licenceId = body.licenceId === null ? null : text(body.licenceId, 40);
      const userId = typeof body.userId === 'string' ? body.userId : null;
      const panelId = typeof body.panelId === 'string' ? body.panelId : null;
      if (!userId === !panelId) throw new AdminError(400, 'bad-input');
      return store.change((d, at) => {
        const target = userId
          ? d.users.find((u) => u.id === userId && u.schoolId === schoolId)
          : d.panels.find((p) => p.id === panelId && p.schoolId === schoolId);
        if (!target) throw new AdminError(404, 'not-found');
        if (licenceId) {
          const l = d.licences.find((x) => x.id === licenceId && x.schoolId === schoolId);
          if (!l) throw new AdminError(404, 'no-licence');
          if (l.kind !== (userId ? 'user' : 'panel')) throw new AdminError(400, 'wrong-kind');
          if (!licenceActive(l, at)) throw new AdminError(400, 'expired');
          if (target.licenceId !== l.id && seatsUsed(d, l.id) >= l.seats) {
            throw new AdminError(409, 'no-seats');
          }
        }
        target.licenceId = licenceId;
        return { ok: true, licenceId };
      });
    }
    throw new AdminError(404, 'not-found');
  }

  const handler = (req: http.IncomingMessage, res: http.ServerResponse): boolean => {
    const url = (req.url ?? '').split('?')[0];
    const m = PREFIX.exec(url);
    if (!m) return false;
    cors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return true;
    }
    const path = [m[1], ...(m[2] ?? '').split('/').filter(Boolean)];
    route(req.method ?? 'GET', path, req).then(
      (body) => send(res, 200, body),
      (e: unknown) => {
        if (e instanceof AdminError) send(res, e.status, { error: e.code });
        else {
          console.error(e);
          send(res, 500, { error: 'server' });
        }
      },
    );
    return true;
  };
  return Object.assign(handler, { store });
}
