/**
 * LMS integration (T40): BoardX as an LTI 1.3 tool, so a recorded lesson opens from a course in
 * Moodle, Canvas or any LTI 1.3 platform.
 *
 * Flow (IMS LTI 1.3 core + OpenID Connect third-party login):
 *   1. The LMS calls /lti/login; we answer with a redirect to the LMS's auth URL, carrying a
 *      one-time state and nonce.
 *   2. The LMS posts a signed id_token to /lti/launch; we check the signature against the LMS's
 *      key set, the issuer, audience, deployment, times, nonce (used once) and message type.
 *   3. We redirect to the app with the lesson to play (`?lesson=<share id>`, as in T24).
 *
 * The lesson comes from the resource link's custom parameter `lesson=<id>`, or from
 * `?lesson=<id>` on the target link. Nothing about the learner is stored or passed on.
 */
import type http from 'node:http';
import {
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  verify as verifySignature,
  type KeyObject,
} from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** A public key in JSON Web Key form */
type JsonWebKey = Record<string, unknown> & { kid?: string; kty?: string; alg?: string };

export interface LtiPlatform {
  /** Shown in logs */
  name?: string;
  /** The platform's issuer: for Moodle the site URL, for Canvas https://canvas.instructure.com */
  issuer: string;
  /** The client id the platform gave this tool */
  clientId: string;
  /** Deployments allowed (empty: any deployment of this client) */
  deploymentIds?: string[];
  /** Moodle: <site>/mod/lti/auth.php */
  authLoginUrl: string;
  /** Moodle: <site>/mod/lti/certs.php */
  jwksUrl: string;
}

export interface LtiConfig {
  /** Where the app is served, e.g. https://board.example */
  appUrl: string;
  /** This server's public base URL, e.g. https://sync.board.example */
  toolUrl: string;
  /** The sync server address the app should load lessons from (ws/wss) */
  syncUrl?: string;
  platforms: LtiPlatform[];
}

export interface LtiOptions {
  config: LtiConfig;
  /** Folder for the tool's own signing key */
  dir: string;
  now?: () => number;
  fetchFn?: typeof fetch;
}

const CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
const LOGIN_TTL_MS = 10 * 60 * 1000;
/** Allowed clock difference with the platform */
const SKEW_S = 60;
const JWKS_TTL_MS = 60 * 60 * 1000;
const SHARE_ID = /^[a-z0-9]{12}$/;

export class LtiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const b64urlJson = (s: string): Record<string, unknown> => {
  try {
    return JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
  } catch {
    throw new LtiError(401, 'malformed token');
  }
};

/** Split and decode a JWT without trusting it */
export function decodeJwt(token: string) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new LtiError(401, 'malformed token');
  return {
    header: b64urlJson(parts[0]),
    payload: b64urlJson(parts[1]),
    signed: `${parts[0]}.${parts[1]}`,
    signature: Buffer.from(parts[2], 'base64url'),
  };
}

/** The lesson to open: custom parameter `lesson`, else ?lesson= on the target link */
export function lessonFromLaunch(payload: Record<string, unknown>): string | null {
  const custom = payload[`${CLAIM}custom`] as Record<string, unknown> | undefined;
  const fromCustom = typeof custom?.lesson === 'string' ? custom.lesson.trim() : '';
  if (SHARE_ID.test(fromCustom)) return fromCustom;
  const target = payload[`${CLAIM}target_link_uri`];
  if (typeof target === 'string') {
    try {
      const id = new URL(target).searchParams.get('lesson') ?? '';
      if (SHARE_ID.test(id)) return id;
    } catch {
      // Not a URL: no lesson
    }
  }
  return null;
}

async function readForm(req: http.IncomingMessage, max = 64 * 1024): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > max) throw new LtiError(413, 'too large');
    chunks.push(c as Buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function page(res: http.ServerResponse, status: number, message: string) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(`BoardX LTI: ${message}`);
}

/** Handles /lti/* requests; returns false for any other path. */
export function createLtiTool({ config, dir, now = Date.now, fetchFn = fetch }: LtiOptions) {
  const logins = new Map<string, { nonce: string; platform: LtiPlatform; expires: number }>();
  const usedNonces = new Map<string, number>();
  const jwksCache = new Map<string, { keys: JsonWebKey[]; at: number }>();
  const base = config.toolUrl.replace(/\/$/, '');

  // The tool's own key pair (published at /lti/jwks for platforms that ask for it)
  const toolKey = (async () => {
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'lti-key.json');
    try {
      return JSON.parse(await readFile(file, 'utf8')) as { kid: string; publicJwk: JsonWebKey };
    } catch {
      const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const key = {
        kid: randomBytes(8).toString('hex'),
        publicJwk: publicKey.export({ format: 'jwk' }),
        privateJwk: privateKey.export({ format: 'jwk' }),
      };
      await writeFile(file, JSON.stringify(key), { mode: 0o600 });
      return key;
    }
  })();

  const findPlatform = (issuer: string | null, clientId: string | null) =>
    config.platforms.find((p) => p.issuer === issuer && (!clientId || p.clientId === clientId)) ??
    null;

  async function platformKey(p: LtiPlatform, kid: unknown, refresh = false): Promise<KeyObject> {
    let cached = jwksCache.get(p.jwksUrl);
    if (!cached || refresh || now() - cached.at > JWKS_TTL_MS) {
      const res = await fetchFn(p.jwksUrl).catch(() => null);
      if (!res?.ok) throw new LtiError(502, 'could not get the platform keys');
      const body = (await res.json()) as { keys?: JsonWebKey[] };
      cached = { keys: body.keys ?? [], at: now() };
      jwksCache.set(p.jwksUrl, cached);
    }
    const jwk = cached.keys.find((k) => (k as { kid?: string }).kid === kid);
    if (!jwk) {
      // The platform may have rotated its keys: look once more
      if (!refresh) return platformKey(p, kid, true);
      throw new LtiError(401, 'unknown signing key');
    }
    return createPublicKey({ key: jwk, format: 'jwk' });
  }

  /** Check a launch's id_token; returns its claims */
  async function verifyLaunch(idToken: string, state: string) {
    const login = logins.get(state);
    logins.delete(state);
    if (!login || login.expires < now()) throw new LtiError(401, 'login expired, start again');
    const { header, payload, signed, signature } = decodeJwt(idToken);
    if (header.alg !== 'RS256') throw new LtiError(401, 'unsupported algorithm');
    const p = login.platform;
    const key = await platformKey(p, header.kid);
    if (!verifySignature('RSA-SHA256', Buffer.from(signed), key, signature)) {
      throw new LtiError(401, 'bad signature');
    }
    const t = now() / 1000;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (payload.iss !== p.issuer) throw new LtiError(401, 'wrong issuer');
    if (!aud.includes(p.clientId)) throw new LtiError(401, 'wrong audience');
    if (aud.length > 1 && payload.azp !== p.clientId) throw new LtiError(401, 'wrong party');
    if (typeof payload.exp !== 'number' || payload.exp < t - SKEW_S) {
      throw new LtiError(401, 'token expired');
    }
    if (typeof payload.iat !== 'number' || payload.iat > t + SKEW_S) {
      throw new LtiError(401, 'token from the future');
    }
    if (payload.nonce !== login.nonce || usedNonces.has(login.nonce)) {
      throw new LtiError(401, 'replayed launch');
    }
    usedNonces.set(login.nonce, now() + LOGIN_TTL_MS);
    const deployment = payload[`${CLAIM}deployment_id`];
    if (typeof deployment !== 'string') throw new LtiError(401, 'no deployment');
    if (p.deploymentIds?.length && !p.deploymentIds.includes(deployment)) {
      throw new LtiError(403, 'deployment not allowed');
    }
    if (payload[`${CLAIM}version`] !== '1.3.0') throw new LtiError(400, 'not LTI 1.3');
    if (payload[`${CLAIM}message_type`] !== 'LtiResourceLinkRequest') {
      throw new LtiError(400, 'only resource links can be opened');
    }
    return payload;
  }

  function sweep() {
    const at = now();
    for (const [k, v] of logins) if (v.expires < at) logins.delete(k);
    for (const [k, exp] of usedNonces) if (exp < at) usedNonces.delete(k);
  }

  async function route(req: http.IncomingMessage, res: http.ServerResponse, path: string) {
    sweep();
    if (path === '/lti/jwks' && req.method === 'GET') {
      const { kid, publicJwk } = await toolKey;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }] }));
      return;
    }
    if (path === '/lti/login' && (req.method === 'GET' || req.method === 'POST')) {
      const params =
        req.method === 'POST'
          ? await readForm(req)
          : new URL(req.url ?? '', 'http://x').searchParams;
      const p = findPlatform(params.get('iss'), params.get('client_id'));
      if (!p) throw new LtiError(403, 'this LMS is not registered with BoardX');
      const loginHint = params.get('login_hint');
      if (!loginHint) throw new LtiError(400, 'no login hint');
      const state = randomBytes(24).toString('base64url');
      const nonce = randomBytes(24).toString('base64url');
      logins.set(state, { nonce, platform: p, expires: now() + LOGIN_TTL_MS });
      const auth = new URL(p.authLoginUrl);
      const set = (k: string, v: string | null) => v !== null && auth.searchParams.set(k, v);
      set('scope', 'openid');
      set('response_type', 'id_token');
      set('response_mode', 'form_post');
      set('prompt', 'none');
      set('client_id', p.clientId);
      set('redirect_uri', `${base}/lti/launch`);
      set('login_hint', loginHint);
      set('lti_message_hint', params.get('lti_message_hint'));
      set('state', state);
      set('nonce', nonce);
      res.writeHead(302, { location: auth.toString(), 'cache-control': 'no-store' });
      res.end();
      return;
    }
    if (path === '/lti/launch' && req.method === 'POST') {
      const form = await readForm(req);
      const error = form.get('error');
      if (error) throw new LtiError(400, `the LMS refused the login (${error.slice(0, 60)})`);
      const payload = await verifyLaunch(form.get('id_token') ?? '', form.get('state') ?? '');
      const lesson = lessonFromLaunch(payload);
      if (!lesson)
        throw new LtiError(404, 'this activity has no lesson (custom parameter lesson=…)');
      const app = new URL(config.appUrl);
      app.searchParams.set('lesson', lesson);
      if (config.syncUrl) app.searchParams.set('server', config.syncUrl);
      res.writeHead(303, { location: app.toString(), 'cache-control': 'no-store' });
      res.end();
      return;
    }
    throw new LtiError(404, 'not found');
  }

  return (req: http.IncomingMessage, res: http.ServerResponse): boolean => {
    const path = (req.url ?? '')
      .split('?')[0]
      .replace(/^\/sync(?=\/lti)/, '')
      .replace(/\/$/, '');
    if (!path.startsWith('/lti/')) return false;
    route(req, res, path).catch((e: unknown) => {
      if (e instanceof LtiError) page(res, e.status, e.message);
      else {
        console.error(e);
        page(res, 500, 'server error');
      }
    });
    return true;
  };
}

/** Read the LTI setup from a JSON file (LTI_CONFIG); null if there is none. */
export async function loadLtiConfig(file: string | undefined): Promise<LtiConfig | null> {
  if (!file) return null;
  const c = JSON.parse(await readFile(file, 'utf8')) as LtiConfig;
  if (!c.appUrl || !c.toolUrl || !Array.isArray(c.platforms)) {
    throw new Error(`${file}: needs appUrl, toolUrl and platforms`);
  }
  return c;
}
