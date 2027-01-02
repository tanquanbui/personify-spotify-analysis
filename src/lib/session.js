// Browser side of the login. The refresh token is in an HttpOnly cookie managed
// by netlify/lib/auth.mjs; only the short-lived access token is held here, in memory.

// ── State ───────────────────────────────────────────────────────────────────
const CACHE_KEY = "personify_cache";
export const SUGGESTIONS_KEY = "personify_suggestions";
export const PILE_KEY = "personify_pile"; // suggestions the user kept or skipped
// Written by earlier versions, which kept tokens readable by page scripts.
const LEGACY_KEYS = ["spotify_access_token", "spotify_refresh_token", "spotify_token_expiry"];
const EXPIRY_BUFFER_MS = 60 * 1000;

let current = null; // { accessToken, expiresAt }

export class SessionError extends Error {
  constructor(code) {
    super(code);
    this.name = "SessionError";
    // no_session | session_revoked | session_aged_out | unavailable | misconfigured
    this.code = code;
  }
}

// Tabs share one cookie. Running one refresh at a time stops two tabs from
// spending the same refresh token, which Spotify may allow only once.
function exclusively(task) {
  return navigator.locks ? navigator.locks.request("personify-session", task) : task();
}

// ── Access tokens ───────────────────────────────────────────────────────────
// Pass `rejected` when Spotify answered 401 for that token.
export async function getAccessToken(rejected) {
  const usable = () =>
    current && current.accessToken !== rejected && Date.now() < current.expiresAt - EXPIRY_BUFFER_MS;
  if (usable()) return current.accessToken;

  return exclusively(async () => {
    // Another request may have refreshed while this one waited.
    if (usable()) return current.accessToken;

    let response;
    try {
      response = await fetch("/api/session", { method: "POST", body: JSON.stringify({ rejected }) });
    } catch {
      throw new SessionError("unavailable");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new SessionError(data.error || "unavailable");
    if (!data.accessToken) throw new SessionError("unavailable");
    current = data;
    return current.accessToken;
  });
}

// ── Login and logout ────────────────────────────────────────────────────────
export function startLogin() {
  // The next login may be a different account, so drop the previous one's data.
  localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(SUGGESTIONS_KEY);
  localStorage.removeItem(PILE_KEY);
  window.location.assign("/api/login");
}

// Throws if the server can't be reached, because the cookie would still be there.
export async function logout() {
  await exclusively(async () => {
    const response = await fetch("/api/logout", { method: "POST" });
    if (!response.ok) throw new SessionError("unavailable");
    current = null;
    localStorage.removeItem(SUGGESTIONS_KEY);
    localStorage.removeItem(PILE_KEY);
    // Other open tabs notice this removal; see onLogoutElsewhere.
    localStorage.setItem(CACHE_KEY, "{}");
    localStorage.removeItem(CACHE_KEY);
  });
}

// Runs `callback` when the user logs out in another tab.
export function onLogoutElsewhere(callback) {
  const listener = (event) => {
    if (event.key !== CACHE_KEY || event.newValue !== null) return;
    current = null;
    callback();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

export function removeLegacyTokens() {
  LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
}

// ── Cached Spotify data (cleared by logout) ─────────────────────────────────
export function readCache(maxAgeMs, key = CACHE_KEY) {
  try {
    const { savedAt, data } = JSON.parse(localStorage.getItem(key));
    return Date.now() - savedAt < maxAgeMs ? data : null;
  } catch {
    return null;
  }
}

export function writeCache(data, key = CACHE_KEY) {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Storage full or blocked: the app works without a cache.
  }
}
