// Spotify login, kept entirely on the server.
//
// The refresh token lives in an encrypted HttpOnly cookie, so page scripts can
// never read it. The browser only ever receives short-lived access tokens.
// Handlers use web-standard Request/Response, so the same code runs in Netlify
// Functions (production) and in the local dev server (vite.config.mjs).
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

// ── Constants ───────────────────────────────────────────────────────────────
const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const SCOPES = 'user-top-read user-read-recently-played user-read-private';

const SESSION_COOKIE = 'personify_session';
const STATE_COOKIE = 'personify_state';
const STATE_MAX_AGE = 10 * 60; // seconds allowed for completing Spotify's login page
// 400 days is the longest browsers allow. It deliberately outlives the refresh
// token so that we can recognise an aged-out login and renew it automatically.
const SESSION_MAX_AGE = 400 * 24 * 60 * 60;

// Spotify refresh tokens last 180 days from authorization; refreshing does not
// extend that. The one-day margin absorbs clock differences.
const REFRESH_LIFETIME_MS = 179 * 24 * 60 * 60 * 1000;
// Refresh slightly early so a token can't expire mid-request.
const EXPIRY_BUFFER_MS = 60 * 1000;
const TOKEN_TIMEOUT_MS = 8000;

// ── Cookie encryption (AES-256-GCM) ─────────────────────────────────────────
const deriveKey = (secret) =>
  Buffer.from(hkdfSync('sha256', secret, 'personify', 'session-cookie-v1', 32));

export function seal(data, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

// Returns null for anything missing, tampered with, or sealed by another key.
export function unseal(value, secret) {
  try {
    const raw = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret), raw.subarray(0, 12), {
      authTagLength: 16,
    });
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

// ── Request/response helpers ────────────────────────────────────────────────
function readCookie(req, name) {
  const pair = (req.headers.get('cookie') || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
}

// Secure is dropped only for plain-http loopback development.
function cookie(req, name, value, maxAge) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function respond(status, { body, location, cookies = [] } = {}) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (location) headers.set('Location', location);
  if (body) headers.set('Content-Type', 'application/json');
  cookies.forEach((c) => headers.append('Set-Cookie', c));
  return new Response(body ? JSON.stringify(body) : null, { status, headers });
}

function sameString(a, b) {
  const [x, y] = [Buffer.from(a || ''), Buffer.from(b || '')];
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

// ── Handler factory (fetch and clock are injectable for tests) ──────────────
export function createAuthHandler({ env = process.env, fetch = globalThis.fetch, now = Date.now } = {}) {
  const sessionSecret = () => env.SESSION_SECRET || env.CLIENT_SECRET;
  const redirectUri = (req) => `${new URL(req.url).origin}/callback`;

  const clearSession = (req) => cookie(req, SESSION_COOKIE, '', 0);
  const saveSession = (req, session) =>
    cookie(req, SESSION_COOKIE, seal(session, sessionSecret()), SESSION_MAX_AGE);

  // Calls Spotify's token endpoint; never throws. `error` is Spotify's OAuth
  // error code, or "unavailable" when the failure is temporary.
  async function requestToken(params) {
    try {
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${env.CLIENT_ID}:${env.CLIENT_SECRET}`).toString('base64')}`,
        },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.access_token) return { data };
      if (res.status === 429 || res.status >= 500) return { error: 'unavailable' };
      return { error: data.error || 'unavailable' };
    } catch {
      return { error: 'unavailable' };
    }
  }

  // GET /api/login: send the user to Spotify.
  function login(req) {
    const url = new URL(req.url);
    // Spotify rejects "localhost" redirect URIs, and cookies are per-host, so
    // the whole login has to happen on 127.0.0.1.
    if (url.hostname === 'localhost') {
      url.hostname = '127.0.0.1';
      return respond(302, { location: url.toString() });
    }
    const state = randomBytes(16).toString('hex');
    const params = new URLSearchParams({
      client_id: env.CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirectUri(req),
      scope: SCOPES,
      state,
    });
    return respond(302, {
      location: `${AUTHORIZE_URL}?${params}`,
      cookies: [cookie(req, STATE_COOKIE, state, STATE_MAX_AGE)],
    });
  }

  // GET /callback: Spotify sends the user back here with a one-time code.
  async function callback(req) {
    const query = new URL(req.url).searchParams;
    const clearState = cookie(req, STATE_COOKIE, '', 0);
    const fail = (reason) => {
      console.error('Spotify login failed:', reason);
      return respond(302, { location: `/?auth_error=${reason}`, cookies: [clearState] });
    };

    // Old bookmarks point here; send them to the app.
    if (!query.has('code') && !query.has('error')) return respond(302, { location: '/wrapped' });
    if (!sameString(query.get('state'), readCookie(req, STATE_COOKIE))) return fail('state_mismatch');
    if (query.has('error')) {
      return fail(query.get('error') === 'access_denied' ? 'access_denied' : 'login_failed');
    }

    const { data, error } = await requestToken({
      grant_type: 'authorization_code',
      code: query.get('code'),
      redirect_uri: redirectUri(req),
    });
    if (error) return fail(error === 'invalid_client' ? 'misconfigured' : 'login_failed');

    const session = {
      refreshToken: data.refresh_token,
      accessToken: data.access_token,
      expiresAt: now() + data.expires_in * 1000,
      authorizedAt: now(),
    };
    return respond(302, { location: '/wrapped', cookies: [clearState, saveSession(req, session)] });
  }

  // POST /api/session: return a working access token, refreshing if needed.
  // Body may hold { rejected }, an access token that Spotify answered with 401.
  async function session(req) {
    const sealed = readCookie(req, SESSION_COOKIE);
    if (!sealed) return respond(401, { body: { error: 'no_session' } });
    const current = unseal(sealed, sessionSecret());
    if (!current) return respond(401, { body: { error: 'no_session' }, cookies: [clearSession(req)] });

    // Reuse the stored token while it is good. Comparing with `rejected` means
    // a tab holding a stale token picks up one another tab already refreshed.
    const { rejected } = (await req.json().catch(() => null)) || {};
    const fresh = now() < current.expiresAt - EXPIRY_BUFFER_MS;
    if (fresh && rejected !== current.accessToken) {
      return respond(200, { body: { accessToken: current.accessToken, expiresAt: current.expiresAt } });
    }

    const { data, error } = await requestToken({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    });

    // Only invalid_grant means the login is really over.
    if (error === 'invalid_grant') {
      const agedOut = now() - current.authorizedAt >= REFRESH_LIFETIME_MS;
      return respond(401, {
        body: { error: agedOut ? 'session_aged_out' : 'session_revoked' },
        cookies: [clearSession(req)],
      });
    }
    // Everything else is temporary or our own misconfiguration: keep the cookie.
    if (error) {
      console.error('Spotify token refresh failed:', error);
      return error === 'unavailable'
        ? respond(503, { body: { error: 'unavailable' } })
        : respond(500, { body: { error: 'misconfigured' } });
    }

    const next = {
      ...current,
      // Spotify may rotate the refresh token; the old one then stops working.
      refreshToken: data.refresh_token ?? current.refreshToken,
      accessToken: data.access_token,
      expiresAt: now() + data.expires_in * 1000,
    };
    return respond(200, {
      body: { accessToken: next.accessToken, expiresAt: next.expiresAt },
      cookies: [saveSession(req, next)],
    });
  }

  // POST /api/logout: the only user action that ends the session.
  const logout = (req) => respond(204, { cookies: [clearSession(req)] });

  // ── Router ────────────────────────────────────────────────────────────────
  const routes = {
    'GET /api/login': login,
    'GET /callback': callback,
    'POST /api/session': session,
    'POST /api/logout': logout,
  };

  return async function handle(req) {
    const route = routes[`${req.method} ${new URL(req.url).pathname}`];
    if (!route) return respond(405, { body: { error: 'method_not_allowed' } });
    if (route !== logout && (!env.CLIENT_ID || !env.CLIENT_SECRET)) {
      console.error('CLIENT_ID and CLIENT_SECRET must be set');
      return req.method === 'GET'
        ? respond(302, { location: '/?auth_error=misconfigured' })
        : respond(500, { body: { error: 'misconfigured' } });
    }
    return route(req);
  };
}

export const AUTH_PATHS = ['/api/login', '/api/session', '/api/logout', '/callback'];
