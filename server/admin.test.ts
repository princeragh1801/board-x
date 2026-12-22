// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any -- loosely typed JSON responses */
import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSyncServer, type SyncServer } from './syncServer';

let server: SyncServer;
let base: string;
let dir: string;
let setupCode = '';

async function start() {
  server = createSyncServer({ port: 0, adminDir: dir, onSetupCode: (c) => (setupCode = c) });
  base = `http://localhost:${await server.ready}`;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'boardx-admin-test-'));
  setupCode = '';
  await start();
});

afterEach(async () => {
  await server.close();
  await rm(dir, { recursive: true, force: true });
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const nextYear = () => new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);

async function owner() {
  await expect.poll(() => setupCode).not.toBe('');
  const r = await call('POST', '/admin/setup', {
    code: setupCode,
    email: 'Owner@BoardX.example',
    name: 'Owner',
    password: 'correct horse battery',
  });
  expect(r.status).toBe(200);
  return r.body.token as string;
}

test('the first owner account needs the setup code from the server console, once', async () => {
  expect((await call('GET', '/admin/status')).body).toEqual({ setup: true });
  await expect.poll(() => setupCode).toMatch(/^[A-Z2-9]{8}$/);
  const bad = await call('POST', '/admin/setup', {
    code: 'WRONG123',
    email: 'a@b.example',
    name: 'A',
    password: 'correct horse battery',
  });
  expect(bad).toEqual({ status: 403, body: { error: 'bad-code' } });
  const weak = await call('POST', '/admin/setup', {
    code: setupCode,
    email: 'a@b.example',
    name: 'A',
    password: 'short',
  });
  expect(weak.body.error).toBe('weak-password');
  const token = await owner();
  expect((await call('GET', '/admin/me', undefined, token)).body).toMatchObject({
    email: 'owner@boardx.example',
    role: 'owner',
  });
  expect((await call('GET', '/admin/status')).body).toEqual({ setup: false });
  const again = await call('POST', '/admin/setup', {
    code: setupCode,
    email: 'x@y.example',
    name: 'X',
    password: 'correct horse battery',
  });
  expect(again.status).toBe(409);
  // Nothing without a login
  expect((await call('GET', '/admin/schools')).status).toBe(401);
  expect((await call('GET', '/admin/schools', undefined, 'forged')).status).toBe(401);
});

test('an admin adds a school and assigns licences to teachers and panels, within the seats', async () => {
  const token = await owner();
  const school = await call(
    'POST',
    '/admin/schools',
    { name: 'Sunrise Public School', kind: 'school', city: 'Pune' },
    token,
  );
  expect(school.status).toBe(200);
  const id = school.body.id as string;
  expect(
    (await call('POST', '/admin/schools', { name: 'sunrise public school', kind: 'school' }, token))
      .status,
  ).toBe(409);

  const users = await call(
    'POST',
    `/admin/schools/${id}/licences`,
    { plan: 'school', kind: 'user', seats: 2, validUntil: nextYear() },
    token,
  );
  const panels = await call(
    'POST',
    `/admin/schools/${id}/licences`,
    { plan: 'school', kind: 'panel', seats: 1, validUntil: nextYear() },
    token,
  );
  expect(users.status).toBe(200);
  const add = (name: string, email: string) =>
    call('POST', `/admin/schools/${id}/users`, { name, email }, token);
  const t1 = (await add('Asha Rao', 'asha@sunrise.example')).body.id;
  const t2 = (await add('Ravi Kumar', 'ravi@sunrise.example')).body.id;
  const t3 = (await add('Meena Iyer', 'meena@sunrise.example')).body.id;
  expect((await add('Asha again', 'ASHA@sunrise.example')).status).toBe(409);

  const assign = (userId: string, licenceId: string | null) =>
    call('POST', `/admin/schools/${id}/assign`, { userId, licenceId }, token);
  expect((await assign(t1, users.body.id)).status).toBe(200);
  expect((await assign(t2, users.body.id)).status).toBe(200);
  // Two seats: the third teacher waits until one is freed
  expect((await assign(t3, users.body.id)).body).toEqual({ error: 'no-seats' });
  // Assigning the same seat again is fine
  expect((await assign(t1, users.body.id)).status).toBe(200);
  // A panel licence can't go to a teacher
  expect((await assign(t3, panels.body.id)).body).toEqual({ error: 'wrong-kind' });
  expect((await assign(t2, null)).status).toBe(200);
  expect((await assign(t3, users.body.id)).status).toBe(200);

  const view = (await call('GET', `/admin/schools/${id}`, undefined, token)).body;
  expect(view.school.name).toBe('Sunrise Public School');
  expect(view.licences.map((l: any) => [l.kind, l.seats, l.used, l.active])).toEqual([
    ['user', 2, 2, true],
    ['panel', 1, 0, true],
  ]);
  expect(view.users.filter((u: any) => u.licenceId).map((u: any) => u.name)).toEqual([
    'Asha Rao',
    'Meena Iyer',
  ]);
  const list = (await call('GET', '/admin/schools', undefined, token)).body;
  expect(list).toMatchObject([{ name: 'Sunrise Public School', seats: 3, users: 3, panels: 0 }]);

  // Licences can't start out expired
  const old = await call(
    'POST',
    `/admin/schools/${id}/licences`,
    { plan: 'school', kind: 'user', seats: 5, validUntil: '2020-01-01' },
    token,
  );
  expect(old.body).toEqual({ error: 'in-the-past' });
});

test('a school admin manages only their school and cannot add licences', async () => {
  const token = await owner();
  const a = (await call('POST', '/admin/schools', { name: 'A School', kind: 'school' }, token))
    .body;
  const b = (await call('POST', '/admin/schools', { name: 'B Coaching', kind: 'institute' }, token))
    .body;
  await call(
    'POST',
    `/admin/schools/${a.id}/users`,
    { name: 'Head', email: 'head@a.example', role: 'admin', password: 'school admin secret' },
    token,
  );
  const login = await call('POST', '/admin/login', {
    email: 'head@a.example',
    password: 'school admin secret',
  });
  expect(login.body.admin).toEqual({
    id: expect.any(String),
    email: 'head@a.example',
    name: 'Head',
    role: 'schoolAdmin',
    schoolId: a.id,
  });
  const head = login.body.token as string;
  expect((await call('GET', '/admin/schools', undefined, head)).body.map((s: any) => s.id)).toEqual(
    [a.id],
  );
  expect((await call('GET', `/admin/schools/${b.id}`, undefined, head)).status).toBe(403);
  expect(
    (
      await call(
        'POST',
        `/admin/schools/${a.id}/licences`,
        { plan: 'pro', kind: 'user', seats: 99, validUntil: nextYear() },
        head,
      )
    ).status,
  ).toBe(403);
  expect(
    (await call('POST', '/admin/schools', { name: 'Mine', kind: 'school' }, head)).status,
  ).toBe(403);
  expect(
    (await call('POST', `/admin/schools/${a.id}/users`, { name: 'T', email: 't@a.example' }, head))
      .status,
  ).toBe(200);
  await call('POST', '/admin/logout', {}, head);
  expect((await call('GET', '/admin/me', undefined, head)).status).toBe(401);
});

test('panels enrol with a code, take a free seat and report usage counts', async () => {
  const token = await owner();
  const s = (await call('POST', '/admin/schools', { name: 'Fleet School', kind: 'school' }, token))
    .body;
  await call(
    'POST',
    `/admin/schools/${s.id}/licences`,
    { plan: 'school', kind: 'panel', seats: 1, validUntil: nextYear() },
    token,
  );
  const { code } = (await call('POST', `/admin/schools/${s.id}/panels/code`, {}, token)).body;
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  expect((await call('POST', '/panels/enrol', { code: 'NOPE00', name: 'X' })).status).toBe(404);
  const p1 = (await call('POST', '/panels/enrol', { code: code.toLowerCase(), name: 'Room 7A' }))
    .body;
  expect(p1).toMatchObject({ school: 'Fleet School', licensed: true });
  const p2 = (await call('POST', '/panels/enrol', { code, name: 'Room 7B' })).body;
  expect(p2.licensed).toBe(false);

  const beat = (tok: string, usage: unknown) =>
    call('POST', '/panels/heartbeat', { token: tok, appVersion: '1.2.0', usage });
  expect((await beat(p1.token, { minutes: 40, lessons: 2, boards: 3 })).body).toMatchObject({
    school: 'Fleet School',
    licensed: true,
    plan: 'school',
  });
  await beat(p1.token, { minutes: 20, lessons: -5, boards: 'x' });
  await beat(p2.token, { minutes: 99_999 });
  expect((await beat('stolen', {})).status).toBe(404);

  const view = (await call('GET', `/admin/schools/${s.id}`, undefined, token)).body;
  expect(view.panels.map((p: any) => [p.name, !!p.licenceId, p.appVersion])).toEqual([
    ['Room 7A', true, '1.2.0'],
    ['Room 7B', false, '1.2.0'],
  ]);
  // Panel tokens are never shown
  expect(JSON.stringify(view)).not.toContain(p1.token);
  expect(view.panels[0].tokenHash).toBeUndefined();
  expect(view.usage.totals).toEqual({ minutes: 40 + 20 + 1440, lessons: 2, boards: 3 });
  expect(view.usage.panelsActive).toBe(2);
  expect(view.usage.days).toHaveLength(30);
});

test('the data survives a restart, without plain passwords', async () => {
  const token = await owner();
  await call('POST', '/admin/schools', { name: 'Kept School', kind: 'business' }, token);
  await server.close();
  setupCode = '';
  await start();
  // An owner exists, so no new setup code is made
  await new Promise((r) => setTimeout(r, 50));
  expect(setupCode).toBe('');
  const login = await call('POST', '/admin/login', {
    email: 'owner@boardx.example',
    password: 'correct horse battery',
  });
  expect(login.status).toBe(200);
  const list = (await call('GET', '/admin/schools', undefined, login.body.token)).body;
  expect(list.map((s: any) => s.name)).toEqual(['Kept School']);
  const raw = await readFile(join(dir, 'admin.json'), 'utf8');
  expect(raw).not.toContain('correct horse battery');
});

test('repeated wrong passwords are slowed down', async () => {
  await owner();
  for (let i = 0; i < 5; i++) {
    const r = await call('POST', '/admin/login', { email: 'owner@boardx.example', password: 'x' });
    expect(r.status).toBe(401);
  }
  const r = await call('POST', '/admin/login', {
    email: 'owner@boardx.example',
    password: 'correct horse battery',
  });
  expect(r).toEqual({ status: 429, body: { error: 'slow-down' } });
});

test('bad input is refused', async () => {
  const token = await owner();
  expect((await call('POST', '/admin/schools', { name: '', kind: 'school' }, token)).status).toBe(
    400,
  );
  expect((await call('POST', '/admin/schools', { name: 'X', kind: 'pirate' }, token)).status).toBe(
    400,
  );
  const res = await fetch(`${base}/admin/login`, { method: 'POST', body: '{not json' });
  expect(res.status).toBe(400);
});
