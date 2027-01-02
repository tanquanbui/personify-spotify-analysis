import { findVibe, forecast } from "./taste";

// Turns raw listening data into the numbers shown on the slides. Pure functions.
// Spotify removed popularity and follower counts from its API in 2026, so
// everything here is derived from rankings, albums, and play times.

// ── Helpers ─────────────────────────────────────────────────────────────────
// Groups items by key and returns [{ key, count, first }], most common first.
// Ties keep their original order, which is Spotify's ranking.
function tally(items, keyOf) {
  const groups = new Map();
  items.forEach((item) => {
    const key = keyOf(item);
    if (key == null) return;
    const group = groups.get(key) || { key, count: 0, first: item };
    group.count += 1;
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

// ── Release years ───────────────────────────────────────────────────────────
function findEras(tracks) {
  const dated = tracks.filter((t) => t.album.year).sort((a, b) => a.album.year - b.album.year);
  if (!dated.length) return null;
  const decadeOf = (t) => Math.floor(t.album.year / 10) * 10;
  const counts = new Map(tally(dated, decadeOf).map((d) => [d.key, d.count]));

  // Include empty decades in between so the chart's axis is honest.
  const decades = [];
  for (let d = decadeOf(dated[0]); d <= decadeOf(dated[dated.length - 1]); d += 10) {
    decades.push({ decade: d, count: counts.get(d) || 0 });
  }
  return {
    decades,
    // Ties go to the decade of the higher-ranked track
    favourite: tally(tracks.filter((t) => t.album.year), decadeOf)[0].key,
    oldest: dated[0],
  };
}

// ── Albums with several top tracks ──────────────────────────────────────────
function findTopAlbum(tracks) {
  const albums = tally(tracks.filter((t) => t.album.type !== "single"), (t) => t.album.id);
  return albums[0]?.count >= 2 ? { ...albums[0].first.album, count: albums[0].count } : null;
}

// ── How concentrated the top tracks are ─────────────────────────────────────
function findFocus(tracks) {
  const credits = tracks.map((t) => t.artists[0]).filter(Boolean);
  const artists = tally(credits, (a) => a.id);
  if (!artists.length) return null;
  return {
    artistCount: artists.length,
    trackCount: credits.length,
    leader: { name: artists[0].first.name, count: artists[0].count },
  };
}

// ── What changed recently, and what never does ──────────────────────────────
function findShift(artists) {
  const ids = (range) => new Set((artists[range] || []).map((a) => a.id));
  const [medium, long] = [ids("medium_term"), ids("long_term")];
  const recent = artists.short_term || [];
  if (!recent.length || !long.size) return null;
  const fresh = recent.filter((a) => !medium.has(a.id) && !long.has(a.id));
  return {
    fresh,
    freshPercent: percent(fresh.length, recent.length),
    constant: recent.filter((a) => medium.has(a.id) && long.has(a.id)),
  };
}

// ── Time of day, from the last 50 plays ─────────────────────────────────────
function findClock(recent) {
  if (recent.length < 10) return null; // too little to call a habit
  const hours = Array(24).fill(0);
  recent.forEach((play) => { hours[new Date(play.playedAt).getHours()] += 1; }); // local time
  const [top] = tally(recent, (play) => play.track.id);
  return {
    hours,
    peak: hours.indexOf(Math.max(...hours)),
    playCount: recent.length,
    onRepeat: top.count >= 3 ? { name: top.first.track.name, count: top.count } : null,
  };
}

// ── Chart movement against the year ─────────────────────────────────────────
// Returns Map(id → places climbed, or "new" if absent from the year's list).
// Null for the year itself, which has nothing longer to compare with.
function findMovement(lists, range) {
  const year = lists.long_term || [];
  if (range === "long_term" || !year.length) return null;
  const rank = new Map(year.map((item, i) => [item.id, i]));
  return new Map(
    (lists[range] || []).map((item, i) => [item.id, rank.has(item.id) ? rank.get(item.id) - i : "new"])
  );
}

// ── Report for one time range ───────────────────────────────────────────────
export function buildReport(data, range) {
  const artists = data.artists[range] || [];
  const tracks = data.tracks[range] || [];
  const report = {
    artists,
    tracks,
    movement: {
      artists: findMovement(data.artists, range),
      tracks: findMovement(data.tracks, range),
    },
    genres: tally(artists.flatMap((a) => a.genres), (g) => g).map((g) => g.key),
    eras: findEras(tracks),
    album: findTopAlbum(tracks),
    focus: findFocus(tracks),
    averageMs: tracks.length
      ? Math.round(tracks.reduce((sum, t) => sum + t.durationMs, 0) / tracks.length)
      : 0,
    explicitPercent: percent(tracks.filter((t) => t.explicit).length, tracks.length),
    // These two compare or ignore ranges, so they don't depend on `range`.
    shift: findShift(data.artists),
    clock: findClock(data.recent),
    forecast: { artists: forecast(data.artists), tracks: forecast(data.tracks) },
  };
  return { ...report, vibe: findVibe(report) };
}
