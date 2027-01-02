// Music suggestions. Spotify closed its recommendation and related-artist
// endpoints, so candidates come from search, in up to 20 requests a day:
//   1. more songs by the artists the forecast expects you to play next
//   2. songs by guests and collaborators of artists you already play
//   3. songs in your genres, if Spotify still returns any
//   4. what your artists released lately
import { forecast } from "./taste";
import { spotifyGet, toAlbum, toTrack } from "./spotify";
import { readCache, SessionError, SUGGESTIONS_KEY, writeCache } from "./session";

// ── Settings ────────────────────────────────────────────────────────────────
const CACHE_MS = 24 * 60 * 60 * 1000;
const SEEDS = 6;
const COLLABORATORS = 6;
const GENRES = 2;
const PER_LIST = 6;
const PER_ARTIST = 2;
const NEW_RELEASE_DAYS = 120;
const DAY_MS = 24 * 60 * 60 * 1000;

const allOf = (lists) => Object.values(lists).flat();

// ── Recognising songs already played ────────────────────────────────────────
// Ignores "- 2011 Remaster" and "(feat. …)" so other versions count as known.
const songKey = (t) =>
  `${t.artists[0]?.id}|${t.name.toLowerCase().replace(/\s+-\s.*$|\s*[([].*$/g, "").trim() || t.name.toLowerCase()}`;

function knownMusic(data) {
  const tracks = [...allOf(data.tracks), ...data.recent.map((play) => play.track)];
  return {
    tracks,
    songs: new Set(tracks.map(songKey)),
    artists: new Set([...allOf(data.artists), ...tracks.map((t) => t.artists[0]).filter(Boolean)].map((a) => a.id)),
  };
}

// ── Seeds ───────────────────────────────────────────────────────────────────
export function findSeeds(data) {
  const expected = forecast(data.artists)?.next.map((n) => n.item);
  const fallback = [data.artists.long_term, data.artists.medium_term, data.artists.short_term].find((l) => l?.length);
  return (expected || fallback || []).slice(0, SEEDS).map(({ id, name }) => ({ id, name }));
}

// Unfamiliar artists credited beside familiar ones, most shared songs first.
// A credit on a song the user plays counts more than one found by searching.
export function findCollaborators(data, found) {
  const known = knownMusic(data);
  const people = new Map();
  const credit = (track, weight) => {
    const via = track.artists.find((a) => known.artists.has(a.id));
    if (!via) return;
    track.artists.filter((a) => a.id && !known.artists.has(a.id)).forEach((a) => {
      const person = people.get(a.id) || { id: a.id, name: a.name, via: via.name, weight: 0 };
      person.weight += weight;
      people.set(a.id, person);
    });
  };
  new Map(known.tracks.map((t) => [t.id, t])).forEach((t) => credit(t, 3));
  new Map(found.map((t) => [t.id, t])).forEach((t) => credit(t, 1));
  return [...people.values()].sort((a, b) => b.weight - a.weight).slice(0, COLLABORATORS);
}

// ── Fetching candidates ─────────────────────────────────────────────────────
const search = (q, type) => `/search?${new URLSearchParams({ q, type, limit: 10 })}`;
const byArtist = (name) => `artist:"${name.replaceAll('"', "")}"`;

// `signal` stops the work, and keeps it out of the cache, after leaving the page.
export async function loadCandidates(data, { signal, now = new Date() } = {}) {
  const seeds = findSeeds(data);
  if (!seeds.length) return null;
  const key = seeds.map((s) => s.id).join();
  const cached = readCache(CACHE_MS, SUGGESTIONS_KEY);
  if (cached?.key === key) return cached;

  // One at a time, since Spotify penalises bursts. A single failed search is
  // skipped; a limit or login problem stops everything.
  let failure = null;
  let succeeded = 0;
  const get = async (path, pick) => {
    signal?.throwIfAborted();
    try {
      const items = pick(await spotifyGet(path))?.items ?? [];
      succeeded += 1;
      return items.filter(Boolean);
    } catch (error) {
      if (error instanceof SessionError || error.status === 429) throw error;
      failure = error;
      return [];
    }
  };
  const tracksFor = async (q) => (await get(search(q, "track"), (r) => r.tracks)).map(toTrack);
  const hasArtist = (id) => (item) => item.artists.some((a) => a.id === id);

  const deeper = [];
  const releases = [];
  for (const seed of seeds) {
    const tracks = (await tracksFor(byArtist(seed.name))).filter(hasArtist(seed.id));
    deeper.push({ seed, tracks });
    const year = now.getFullYear();
    const albums = await get(search(`${byArtist(seed.name)} year:${year - 1}-${year}`, "album"), (r) => r.albums);
    releases.push(...albums.map(toAlbum).filter(hasArtist(seed.id)));
  }

  const collaborators = [];
  for (const person of findCollaborators(data, deeper.flatMap((d) => d.tracks))) {
    collaborators.push({ person, tracks: (await tracksFor(byArtist(person.name))).filter(hasArtist(person.id)) });
  }

  const genres = [];
  const favourites = [...new Set((data.artists.medium_term || []).flatMap((a) => a.genres))].slice(0, GENRES);
  for (const genre of favourites) genres.push({ genre, tracks: await tracksFor(`genre:"${genre}"`) });

  if (!succeeded && failure) throw failure;
  signal?.throwIfAborted();
  const candidates = { key, deeper, collaborators, genres, releases };
  writeCache(candidates, SUGGESTIONS_KEY);
  return candidates;
}

// ── Choosing ────────────────────────────────────────────────────────────────
// Takes turns between sources so one artist can't fill a list, and within each
// source prefers the decades the user plays most.
function takeTurns(sources, known, decadeShare) {
  const perArtist = new Map();
  const queues = sources.map(({ tracks, reason }) =>
    tracks
      .map((track, i) => ({ track, reason, score: decadeShare(track) - i * 0.03 })) // search order is relevance
      .sort((a, b) => b.score - a.score)
  );
  const picks = [];
  while (picks.length < PER_LIST && queues.some((q) => q.length)) {
    for (const queue of queues) {
      while (queue.length && picks.length < PER_LIST) {
        const { track, reason } = queue.shift();
        const artist = track.artists[0]?.id;
        if (known.has(songKey(track)) || (perArtist.get(artist) || 0) >= PER_ARTIST) continue;
        known.add(songKey(track));
        perArtist.set(artist, (perArtist.get(artist) || 0) + 1);
        picks.push({ track, reason });
        break;
      }
    }
  }
  return picks;
}

export function pickSuggestions(data, candidates, now = new Date()) {
  const known = knownMusic(data);
  const decade = (t) => Math.floor(t.album.year / 10);
  const dated = known.tracks.filter((t) => t.album.year);
  const decadeShare = (t) =>
    dated.length && t.album.year ? dated.filter((k) => decade(k) === decade(t)).length / dated.length : 0;
  const unfamiliar = (t) => !known.artists.has(t.artists[0]?.id);

  const discover = takeTurns(
    [
      ...candidates.collaborators.map(({ person, tracks }) => ({
        tracks: tracks.filter(unfamiliar), reason: `Has recorded with ${person.via}`,
      })),
      ...candidates.genres.map(({ genre, tracks }) => ({
        tracks: tracks.filter(unfamiliar), reason: `Because you play ${genre}`,
      })),
    ],
    known.songs, decadeShare
  );
  const deeper = takeTurns(
    candidates.deeper.map(({ seed, tracks }) => ({
      tracks: tracks.filter((t) => !unfamiliar(t)), reason: `More from ${seed.name}`,
    })),
    known.songs, decadeShare
  );

  // Only full dates can be called recent; some albums carry just a year
  const age = (album) => (now - Date.parse(album.released)) / DAY_MS;
  const playedAlbums = new Set(known.tracks.map((t) => t.album.id));
  const releases = [...new Map(candidates.releases.map((a) => [a.id, a])).values()]
    .filter((a) => a.released?.length === 10 && age(a) >= 0 && age(a) <= NEW_RELEASE_DAYS && !playedAlbums.has(a.id))
    .sort((a, b) => b.released.localeCompare(a.released))
    .slice(0, PER_LIST);

  return { discover, deeper, releases };
}

// ── One deck from the three lists, taking turns ─────────────────────────────
const formatDate = (day) =>
  new Date(`${day}T00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" });
const names = (artists) => artists.map((a) => a.name).join(", ");

export function buildDeck({ discover, deeper, releases }) {
  const song = ({ track, reason }) =>
    ({ id: track.id, name: track.name, artists: names(track.artists), image: track.album.image, url: track.url, reason });
  const lists = [
    discover.map(song),
    deeper.map(song),
    releases.map((a) => ({
      id: a.id, name: a.name, artists: names(a.artists), image: a.image, url: a.url,
      reason: `New release, out since ${formatDate(a.released)}`,
    })),
  ];
  return Array.from({ length: PER_LIST }, (_, i) => lists.map((list) => list[i])).flat().filter(Boolean);
}
