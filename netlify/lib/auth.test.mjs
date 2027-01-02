// Run with: npm run test:server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthHandler, seal, unseal } from './auth.mjs';

// ── Test setup ──────────────────────────────────────────────────────────────
const env = { CLIENT_ID: 'id', CLIENT_SECRET: 'secret' };
const ORIGIN = 'https://app.example';
const DAY = 24 * 60 * 60 * 1000;
console.error = () => {}; // failures are expected here

const json = (status, body) => async () => new Response(JSON.stringify(body), { status });
const tokens = (extra) => json(200, { access_token: 'new-access', expires_in: 3600, ...extra });

// Calls the handler with a fake Spotify and a fixed clock.
function call(method, path, { cookie = '', body, spotify, time = 0, origin = ORIGIN } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return spotify();
  };
  const handle = createAuthHandler({ env, fetch, now: () => time });
  const req = new Request(origin + path, {
    method,
    headers: { cookie },
    body: body && JSON.stringify(body),
  });
  return handle(req).then((res) => ({ res, calls }));
}

const stored = { refreshToken: 'r1', accessToken: 'a1', expiresAt: 3600_000, authorizedAt: 0 };
const sessionCookie = (s = stored) => `personify_session=${seal(s, 'secret')}`;
const savedSession = (res) => {
  const c = res.headers.getSetCookie().find((x) => x.startsWith('personify_session='));
  return c && unseal(c.split(';')[0].split('=')[1], 'secret');
};
const clearsSession = (res) =>
  res.headers.getSetCookie().some((c) => c.startsWith('personify_session=;') && c.includes('Max-Age=0'));

// ── Login and callback ──────────────────────────────────────────────────────
test('login redirects to Spotify with state and matching redirect URI', async () => {
  const { res } = await call('GET', '/api/login');
  const url = new URL(res.headers.get('location'));
  assert.equal(url.origin, 'https://accounts.spotify.com');
  assert.equal(url.searchParams.get('redirect_uri'), `${ORIGIN}/callback`);
  const [cookie] = res.headers.getSetCookie();
  assert.ok(cookie.includes(url.searchParams.get('state')));
  assert.match(cookie, /HttpOnly.*Secure/);
});

test('login moves localhost to 127.0.0.1', async () => {
  const { res } = await call('GET', '/api/login', { origin: 'http://localhost:3000' });
  assert.equal(res.headers.get('location'), 'http://127.0.0.1:3000/api/login');
});

test('callback stores an HttpOnly session and opens the app', async () => {
  const { res, calls } = await call('GET', '/callback?code=c&state=s', {
    cookie: 'personify_state=s',
    spotify: tokens({ refresh_token: 'r1' }),
  });
  assert.equal(res.headers.get('location'), '/wrapped');
  assert.equal(calls[0].init.body.get('redirect_uri'), `${ORIGIN}/callback`);
  assert.equal(savedSession(res).refreshToken, 'r1');
  assert.ok(res.headers.getSetCookie().every((c) => c.includes('HttpOnly')));
});

test('callback rejects a wrong or missing state without contacting Spotify', async () => {
  for (const [query, cookie] of [['code=c&state=x', 'personify_state=s'], ['code=c&state=s', ''], ['code=c', '']]) {
    const { res, calls } = await call('GET', `/callback?${query}`, { cookie });
    assert.equal(res.headers.get('location'), '/?auth_error=state_mismatch');
    assert.equal(calls.length, 0);
  }
});

test('callback reports a declined login', async () => {
  const { res } = await call('GET', '/callback?error=access_denied&state=s', { cookie: 'personify_state=s' });
  assert.equal(res.headers.get('location'), '/?auth_error=access_denied');
});

// ── Session persistence ─────────────────────────────────────────────────────
test('a valid stored token is reused without calling Spotify', async () => {
  const { res, calls } = await call('POST', '/api/session', { cookie: sessionCookie() });
  assert.equal((await res.json()).accessToken, 'a1');
  assert.equal(calls.length, 0);
});

test('an expired token is refreshed and a rotated refresh token is saved', async () => {
  const { res } = await call('POST', '/api/session', {
    cookie: sessionCookie(), time: 30 * DAY, spotify: tokens({ refresh_token: 'r2' }),
  });
  assert.equal((await res.json()).accessToken, 'new-access');
  assert.equal(savedSession(res).refreshToken, 'r2');
  assert.equal(savedSession(res).authorizedAt, 0);
});

test('the old refresh token is kept when Spotify sends none', async () => {
  const { res } = await call('POST', '/api/session', { cookie: sessionCookie(), time: DAY, spotify: tokens() });
  assert.equal(savedSession(res).refreshToken, 'r1');
});

test('a rejected token forces a refresh, unless it was already replaced', async () => {
  const forced = await call('POST', '/api/session', { cookie: sessionCookie(), body: { rejected: 'a1' }, spotify: tokens() });
  assert.equal(forced.calls.length, 1);
  const replaced = await call('POST', '/api/session', { cookie: sessionCookie(), body: { rejected: 'a0' } });
  assert.equal(replaced.calls.length, 0);
});

test('temporary and configuration failures keep the user logged in', async () => {
  const cases = [
    [json(500, {}), 503], [json(429, {}), 503],
    [async () => { throw new Error('offline'); }, 503],
    [json(400, { error: 'invalid_client' }), 500],
  ];
  for (const [spotify, status] of cases) {
    const { res } = await call('POST', '/api/session', { cookie: sessionCookie(), time: DAY, spotify });
    assert.equal(res.status, status);
    assert.equal(res.headers.getSetCookie().length, 0);
  }
});

test('invalid_grant ends the session and says whether it aged out', async () => {
  for (const [time, error] of [[DAY, 'session_revoked'], [181 * DAY, 'session_aged_out']]) {
    const { res } = await call('POST', '/api/session', {
      cookie: sessionCookie(), time, spotify: json(400, { error: 'invalid_grant' }),
    });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, error);
    assert.ok(clearsSession(res));
  }
});

test('missing and tampered cookies are not sessions', async () => {
  for (const cookie of ['', 'personify_session=garbage', `personify_session=${seal(stored, 'other-key')}`]) {
    const { res } = await call('POST', '/api/session', { cookie });
    assert.equal(res.status, 401);
  }
});

// ── Logout ──────────────────────────────────────────────────────────────────
test('logout clears the session and cannot be triggered by GET', async () => {
  assert.ok(clearsSession((await call('POST', '/api/logout', { cookie: sessionCookie() })).res));
  assert.equal((await call('GET', '/api/logout')).res.status, 405);
});
