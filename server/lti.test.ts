// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any -- loosely typed JWT claims */
// A simulated LTI 1.3 platform (signs launches the way Moodle and Canvas do) talks to the
// BoardX tool through the real sync server.
import { afterEach, beforeEach, expect, test } from 'vitest';
import http from 'node:http';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSyncServer, type SyncServer } from './syncServer';
import { lessonFromLaunch, loadLtiConfig, type LtiConfig } from './lti';

const CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
const ISSUER = 'https://moodle.example.edu';
const CLIENT = 'boardx-client';
const LESSON = 'abc123def456';

let dir: string;
let server: SyncServer;
let base: string;
let platform: http.Server;
let platformUrl: string;
let keys: { kid: string; privateKey: KeyObject; publicKey: KeyObject }[];
let jwksCalls = 0;

function newKey(kid: string) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, publicKey };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'boardx-lti-test-'));
  keys = [newKey('k1')];
  jwksCalls = 0;
  platform = http.createServer((req, res) => {
    if (req.url === '/mod/lti/certs.php') {
      jwksCalls++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          keys: keys.map((k) => ({ ...k.publicKey.export({ format: 'jwk' }), kid: k.kid })),
        }),
      );
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => platform.listen(0, r));
  platformUrl = `http://localhost:${(platform.address() as { port: number }).port}`;
  const lti: LtiConfig = {
    appUrl: 'https://board.example.edu/',
    toolUrl: 'https://board.example.edu/sync',
    syncUrl: 'wss://board.example.edu/sync',
    platforms: [
      {
        name: 'Test Moodle',
        issuer: ISSUER,
        clientId: CLIENT,
        deploymentIds: ['1'],
        authLoginUrl: `${platformUrl}/mod/lti/auth.php`,
        jwksUrl: `${platformUrl}/mod/lti/certs.php`,
      },
    ],
  };
  server = createSyncServer({ port: 0, adminDir: dir, onSetupCode: () => {}, lti });
  base = `http://localhost:${await server.ready}`;
});

afterEach(async () => {
  await server.close();
  await new Promise((r) => platform.close(r));
  await rm(dir, { recursive: true, force: true });
});

/** Step 1: the LMS starts a login; the tool sends the browser back with state and nonce */
async function startLogin(params: Record<string, string> = {}) {
  const res = await fetch(`${base}/lti/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      iss: ISSUER,
      client_id: CLIENT,
      login_hint: 'teacher-7',
      lti_message_hint: 'link-42',
      target_link_uri: 'https://board.example.edu/sync/lti/launch',
      ...params,
    }),
  });
  return res;
}

function jwt(
  payload: Record<string, unknown>,
  key = keys[0],
  header: Record<string, unknown> = {},
) {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const signed = `${enc({ alg: 'RS256', typ: 'JWT', kid: key.kid, ...header })}.${enc(payload)}`;
  const signature = sign('RSA-SHA256', Buffer.from(signed), key.privateKey).toString('base64url');
  return `${signed}.${signature}`;
}

function claims(nonce: string, extra: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: ISSUER,
    aud: CLIENT,
    sub: 'teacher-7',
    iat: now,
    exp: now + 300,
    nonce,
    [`${CLAIM}deployment_id`]: '1',
    [`${CLAIM}version`]: '1.3.0',
    [`${CLAIM}message_type`]: 'LtiResourceLinkRequest',
    [`${CLAIM}resource_link`]: { id: 'link-42', title: 'Fractions lesson' },
    [`${CLAIM}custom`]: { lesson: LESSON },
    ...extra,
  };
}

function launch(form: Record<string, string>) {
  return fetch(`${base}/lti/launch`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
}

/** Login, then post a launch signed with the given claims */
async function fullLaunch(make: (nonce: string) => Record<string, unknown>, key = keys[0]) {
  const login = await startLogin();
  const auth = new URL(login.headers.get('location')!);
  const state = auth.searchParams.get('state')!;
  const nonce = auth.searchParams.get('nonce')!;
  const res = await launch({ id_token: jwt(make(nonce), key), state });
  return { res, state, nonce, text: res.status === 303 ? '' : await res.text() };
}

test('login sends the browser to the LMS with a fresh state and nonce', async () => {
  const res = await startLogin();
  expect(res.status).toBe(302);
  const auth = new URL(res.headers.get('location')!);
  expect(auth.origin + auth.pathname).toBe(`${platformUrl}/mod/lti/auth.php`);
  const p = Object.fromEntries(auth.searchParams);
  expect(p).toMatchObject({
    scope: 'openid',
    response_type: 'id_token',
    response_mode: 'form_post',
    prompt: 'none',
    client_id: CLIENT,
    redirect_uri: 'https://board.example.edu/sync/lti/launch',
    login_hint: 'teacher-7',
    lti_message_hint: 'link-42',
  });
  expect(p.state.length).toBeGreaterThan(20);
  expect(p.nonce.length).toBeGreaterThan(20);
  const again = new URL((await startLogin()).headers.get('location')!);
  expect(again.searchParams.get('state')).not.toBe(p.state);

  // GET works too (Canvas and some Moodle setups)
  const get = await fetch(
    `${base}/lti/login?iss=${encodeURIComponent(ISSUER)}&login_hint=x&client_id=${CLIENT}`,
    { redirect: 'manual' },
  );
  expect(get.status).toBe(302);
});

test('login refuses an LMS that is not registered, or no login hint', async () => {
  expect((await startLogin({ iss: 'https://other.example' })).status).toBe(403);
  expect((await startLogin({ client_id: 'someone-else' })).status).toBe(403);
  expect((await startLogin({ login_hint: '' })).status).toBe(400);
});

test('a signed launch opens the lesson in BoardX', async () => {
  const { res } = await fullLaunch((n) => claims(n));
  expect(res.status).toBe(303);
  const app = new URL(res.headers.get('location')!);
  expect(app.origin + app.pathname).toBe('https://board.example.edu/');
  expect(app.searchParams.get('lesson')).toBe(LESSON);
  expect(app.searchParams.get('server')).toBe('wss://board.example.edu/sync');
});

test('the lesson can also come from the target link', async () => {
  const { res } = await fullLaunch((n) =>
    claims(n, {
      [`${CLAIM}custom`]: {},
      [`${CLAIM}target_link_uri`]: `https://board.example.edu/sync/lti/launch?lesson=${LESSON}`,
    }),
  );
  expect(res.status).toBe(303);
  expect(new URL(res.headers.get('location')!).searchParams.get('lesson')).toBe(LESSON);
});

test('a launch can be used only once', async () => {
  const login = await startLogin();
  const auth = new URL(login.headers.get('location')!);
  const state = auth.searchParams.get('state')!;
  const token = jwt(claims(auth.searchParams.get('nonce')!));
  expect((await launch({ id_token: token, state })).status).toBe(303);
  const replay = await launch({ id_token: token, state });
  expect(replay.status).toBe(401);
});

test('forged and wrong launches are refused', async () => {
  const forger = newKey('k1'); // same key id, different key
  expect((await fullLaunch((n) => claims(n), forger)).res.status).toBe(401);

  const cases: [string, (n: string) => Record<string, unknown>, number, string][] = [
    ['other audience', (n) => claims(n, { aud: 'not-boardx' }), 401, 'audience'],
    ['other issuer', (n) => claims(n, { iss: 'https://evil.example' }), 401, 'issuer'],
    ['wrong nonce', () => claims('made-up'), 401, 'replayed'],
    ['expired', (n) => claims(n, { exp: Math.floor(Date.now() / 1000) - 3600 }), 401, 'expired'],
    ['future', (n) => claims(n, { iat: Math.floor(Date.now() / 1000) + 3600 }), 401, 'future'],
    ['deployment', (n) => claims(n, { [`${CLAIM}deployment_id`]: '9' }), 403, 'deployment'],
    ['version', (n) => claims(n, { [`${CLAIM}version`]: '1.1' }), 400, 'LTI 1.3'],
    [
      'deep link',
      (n) => claims(n, { [`${CLAIM}message_type`]: 'LtiDeepLinkingRequest' }),
      400,
      'resource links',
    ],
    ['no lesson', (n) => claims(n, { [`${CLAIM}custom`]: { lesson: 'nope' } }), 404, 'lesson'],
    ['many audiences without azp', (n) => claims(n, { aud: [CLIENT, 'other'] }), 401, 'party'],
  ];
  for (const [name, make, status, words] of cases) {
    const { res, text } = await fullLaunch(make);
    expect(res.status, name).toBe(status);
    expect(text, name).toContain(words);
  }
});

test('a launch without a login, a broken token or an LMS error is refused', async () => {
  expect((await launch({ id_token: jwt(claims('x')), state: 'unknown' })).status).toBe(401);
  const login = await startLogin();
  const state = new URL(login.headers.get('location')!).searchParams.get('state')!;
  expect((await launch({ id_token: 'not.a.jwt.at-all', state })).status).toBe(401);
  const refused = await launch({ error: 'login_required', state });
  expect(refused.status).toBe(400);
  expect(await refused.text()).toContain('login_required');
});

test('a rotated platform key is fetched again', async () => {
  expect((await fullLaunch((n) => claims(n))).res.status).toBe(303);
  expect(jwksCalls).toBe(1);
  keys.push(newKey('k2'));
  expect((await fullLaunch((n) => claims(n), keys[1])).res.status).toBe(303);
  expect(jwksCalls).toBe(2);
  // Cached now: no third fetch
  expect((await fullLaunch((n) => claims(n), keys[1])).res.status).toBe(303);
  expect(jwksCalls).toBe(2);
});

test('the tool publishes one stable public key', async () => {
  const a = (await (await fetch(`${base}/lti/jwks`)).json()) as any;
  expect(a.keys).toHaveLength(1);
  expect(a.keys[0]).toMatchObject({ kty: 'RSA', alg: 'RS256', use: 'sig' });
  expect(a.keys[0].d).toBeUndefined(); // never the private part
  await server.close();
  server = createSyncServer({
    port: 0,
    adminDir: dir,
    onSetupCode: () => {},
    lti: { appUrl: 'https://x/', toolUrl: 'https://x', platforms: [] },
  });
  base = `http://localhost:${await server.ready}`;
  const b = (await (await fetch(`${base}/lti/jwks`)).json()) as any;
  expect(b.keys[0].kid).toBe(a.keys[0].kid);
});

test('without an LTI setup the routes do not exist', async () => {
  await server.close();
  server = createSyncServer({ port: 0, adminDir: dir, onSetupCode: () => {} });
  base = `http://localhost:${await server.ready}`;
  const res = await fetch(`${base}/lti/jwks`);
  expect(res.status).not.toBe(200);
});

test('lessonFromLaunch and loadLtiConfig', async () => {
  expect(lessonFromLaunch({ [`${CLAIM}custom`]: { lesson: ` ${LESSON} ` } })).toBe(LESSON);
  expect(lessonFromLaunch({ [`${CLAIM}target_link_uri`]: 'not a url' })).toBeNull();
  expect(await loadLtiConfig(undefined)).toBeNull();
  const file = join(dir, 'lti.json');
  await writeFile(
    file,
    JSON.stringify({ appUrl: 'https://a/', toolUrl: 'https://a', platforms: [] }),
  );
  expect((await loadLtiConfig(file))?.appUrl).toBe('https://a/');
  await writeFile(file, JSON.stringify({ appUrl: 'https://a/' }));
  await expect(loadLtiConfig(file)).rejects.toThrow();
});
