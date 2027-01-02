// Spotify Web API client.
// Docs: https://developer.spotify.com/documentation/web-api
import { getAccessToken, readCache, writeCache, SessionError } from "./session";

// ── Constants ───────────────────────────────────────────────────────────────
const API = "https://api.spotify.com/v1";
const MAX_RETRIES = 3;
const MAX_WAIT_SECONDS = 15; // longer waits are reported instead of sat through
// Spotify counts requests against a quota and asks apps to cache responses.
const CACHE_MS = 30 * 60 * 1000;

export const RANGES = [
  { id: "short_term", label: "4 weeks", phrase: "the last 4 weeks" },
  { id: "medium_term", label: "6 months", phrase: "the last 6 months" },
  { id: "long_term", label: "1 year", phrase: "the last year" },
];

export class SpotifyApiError extends Error {
  constructor(message, { status, reason = null }) {
    super(message);
    this.name = "SpotifyApiError";
    this.status = status;
    this.reason = reason; // e.g. "QUOTA_EXCEEDED"
  }
}

const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

// ── Single request ──────────────────────────────────────────────────────────
export async function spotifyGet(path) {
  let token = await getAccessToken();
  let renewed = false;

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) return response.json();

    // 401: renew the token and retry once, as the docs prescribe.
    if (response.status === 401) {
      if (renewed) throw new SessionError("session_revoked");
      renewed = true;
      token = await getAccessToken(token);
      continue;
    }

    const body = await response.json().catch(() => ({}));
    const reason = body.error?.reason ?? null;
    const wait = Number(response.headers.get("Retry-After")) || 1;

    // 429: short rate limits are worth waiting for; an exhausted quota is not.
    if (
      response.status === 429 && reason !== "QUOTA_EXCEEDED" &&
      attempt < MAX_RETRIES && wait <= MAX_WAIT_SECONDS
    ) {
      await sleep(wait);
      continue;
    }
    throw new SpotifyApiError(body.error?.message || "Spotify request failed", {
      status: response.status,
      reason,
    });
  }
}

// ── Trim responses to the fields the app uses ───────────────────────────────
const toArtist = (a) => ({
  id: a.id,
  name: a.name,
  image: a.images?.[0]?.url ?? null,
  url: a.external_urls?.spotify ?? null,
  // No longer documented, so it may be missing; genre slides are then skipped.
  genres: a.genres ?? [],
});

export const toTrack = (t) => ({
  id: t.id,
  name: t.name,
  url: t.external_urls?.spotify ?? null,
  durationMs: t.duration_ms ?? 0,
  explicit: Boolean(t.explicit),
  artists: (t.artists ?? []).map(({ id, name }) => ({ id, name })),
  album: {
    id: t.album?.id ?? null,
    name: t.album?.name ?? "",
    type: t.album?.album_type ?? null,
    image: t.album?.images?.[0]?.url ?? null,
    url: t.album?.external_urls?.spotify ?? null,
    artist: (t.album?.artists ?? []).map((a) => a.name).join(", "),
    year: Number(t.album?.release_date?.slice(0, 4)) || null,
  },
});

export const toAlbum = (a) => ({
  id: a.id,
  name: a.name,
  image: a.images?.[0]?.url ?? null,
  url: a.external_urls?.spotify ?? null,
  released: a.release_date ?? null,
  artists: (a.artists ?? []).map(({ id, name }) => ({ id, name })),
});

// ── Everything the report needs ─────────────────────────────────────────────
export async function loadListeningData({ force = false } = {}) {
  const cached = !force && readCache(CACHE_MS);
  if (cached) return cached;

  const top = (type, mapItem) =>
    Promise.all(
      RANGES.map(async ({ id }) => {
        const page = await spotifyGet(`/me/top/${type}?time_range=${id}&limit=50`);
        return [id, page.items.filter(Boolean).map(mapItem)];
      })
    ).then(Object.fromEntries);

  const [profile, artists, tracks, recent] = await Promise.all([
    spotifyGet("/me"),
    top("artists", toArtist),
    top("tracks", toTrack),
    spotifyGet("/me/player/recently-played?limit=50"),
  ]);

  const data = {
    profile: { name: profile.display_name || null, image: profile.images?.[0]?.url ?? null },
    artists,
    tracks,
    recent: recent.items
      .filter((play) => play?.track)
      .map((play) => ({ playedAt: play.played_at, track: toTrack(play.track) })),
  };
  writeCache(data);
  return data;
}
