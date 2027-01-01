import { beforeEach, expect, test, vi } from "vitest";

// ── Fake fetch: /api/session plus a scripted Spotify API ────────────────────
let session, spotify, calls;
const reply = (status, body = {}, headers = {}) => ({
  ok: status < 400, status, json: async () => body, headers: { get: (h) => headers[h] ?? null },
});

beforeEach(() => {
  vi.resetModules(); // the access token is module state
  localStorage.clear();
  calls = { session: [], spotify: [] };
  let issued = 0;
  session = () => reply(200, { accessToken: `t${++issued}`, expiresAt: Date.now() + 3600_000 });
  global.fetch = vi.fn(async (url, init) => {
    if (url === "/api/session") { calls.session.push(JSON.parse(init.body)); return session(); }
    calls.spotify.push(init.headers.Authorization);
    return spotify(calls.spotify.length);
  });
});

test("parallel requests share one token request", async () => {
  const { spotifyGet } = await import("./spotify");
  spotify = () => reply(200, { ok: 1 });
  await spotifyGet("/me");
  await Promise.all([spotifyGet("/me"), spotifyGet("/me")]);
  expect(calls.session).toHaveLength(1);
});

test("a 401 renews the token and retries once", async () => {
  const { spotifyGet } = await import("./spotify");
  spotify = (n) => (n === 1 ? reply(401) : reply(200, { ok: 1 }));
  await expect(spotifyGet("/me")).resolves.toEqual({ ok: 1 });
  expect(calls.session[1]).toEqual({ rejected: "t1" });
  expect(calls.spotify).toEqual(["Bearer t1", "Bearer t2"]);
});

test("a second 401 stops instead of looping", async () => {
  const { spotifyGet } = await import("./spotify");
  spotify = () => reply(401);
  await expect(spotifyGet("/me")).rejects.toMatchObject({ code: "session_revoked" });
  expect(calls.spotify).toHaveLength(2);
});

test("rate limits are retried, exhausted quotas are not", async () => {
  const { spotifyGet } = await import("./spotify");
  spotify = (n) => (n === 1 ? reply(429, {}, { "Retry-After": "0.01" }) : reply(200, { ok: 1 }));
  await expect(spotifyGet("/me")).resolves.toEqual({ ok: 1 });
  calls.spotify = [];
  spotify = () => reply(429, { error: { reason: "QUOTA_EXCEEDED" } });
  await expect(spotifyGet("/me")).rejects.toMatchObject({ status: 429, reason: "QUOTA_EXCEEDED" });
  expect(calls.spotify).toHaveLength(1);
});

test("being offline is reported as temporary, not as logged out", async () => {
  const { spotifyGet } = await import("./spotify");
  session = () => { throw new TypeError("Failed to fetch"); };
  await expect(spotifyGet("/me")).rejects.toMatchObject({ code: "unavailable" });
});

test("data is cached, and logout clears it", async () => {
  const { loadListeningData } = await import("./spotify");
  const { logout } = await import("./session");
  spotify = () => reply(200, { items: [] });
  await loadListeningData();
  await loadListeningData();
  expect(calls.spotify).toHaveLength(8);
  global.fetch = vi.fn(async () => reply(204));
  await logout();
  expect(localStorage.length).toBe(0);
});
