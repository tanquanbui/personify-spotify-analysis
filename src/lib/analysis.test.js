import { expect, test } from "vitest";
import { buildReport } from "./analysis";

// ── Sample data ─────────────────────────────────────────────────────────────
const artist = (id, genres = []) => ({ id, name: id.toUpperCase(), genres });
const track = (id, artistId, year, album = {}, extra = {}) => ({
  id, name: id, durationMs: 200000, explicit: false, artists: [artist(artistId)],
  album: { id: `al-${id}`, type: "album", year, ...album }, ...extra,
});
const play = (hour, t) => ({ playedAt: new Date(2026, 5, 1, hour).toISOString(), track: t });
const empty = { short_term: [], medium_term: [], long_term: [] };
const data = (over) => ({ artists: empty, tracks: empty, recent: [], ...over });

test("new and empty accounts give an empty report, not a crash", () => {
  const report = buildReport(data(), "long_term");
  expect(report).toMatchObject({ artists: [], tracks: [], genres: [], eras: null, album: null, focus: null, shift: null, clock: null });
});

test("eras include empty decades and ignore unknown years", () => {
  const long_term = [track("a", "x", 2011), track("b", "x", 2015), track("c", "x", 1994), track("d", "x", null)];
  const { eras } = buildReport(data({ tracks: { ...empty, long_term } }), "long_term");
  expect(eras.decades).toEqual([{ decade: 1990, count: 1 }, { decade: 2000, count: 0 }, { decade: 2010, count: 2 }]);
  expect(eras.favourite).toBe(2010);
  expect(eras.oldest.name).toBe("c");
});

test("tied decades go to the higher-ranked track", () => {
  const long_term = [track("a", "x", 2011), track("b", "x", 1984)];
  expect(buildReport(data({ tracks: { ...empty, long_term } }), "long_term").eras.favourite).toBe(2010);
});

test("focus, album, length, and explicit share", () => {
  const same = { id: "al", name: "Album" };
  const long_term = [
    track("a", "x", 2020, same, { explicit: true }),
    track("b", "x", 2020, same, { durationMs: 100000 }),
    track("c", "y", 2020),
    track("d", "z", 2020),
  ];
  const report = buildReport(data({ tracks: { ...empty, long_term } }), "long_term");
  expect(report.focus).toEqual({ artistCount: 3, trackCount: 4, leader: { name: "X", count: 2 } });
  expect(report.album).toMatchObject({ name: "Album", count: 2 });
  expect(report.averageMs).toBe(175000);
  expect(report.explicitPercent).toBe(25);
});

test("shift separates new artists from constants", () => {
  const artists = {
    short_term: [artist("new"), artist("old"), artist("recent"), artist("old2")],
    medium_term: [artist("old"), artist("recent"), artist("old2")],
    long_term: [artist("old"), artist("old2")],
  };
  const { shift } = buildReport(data({ artists }), "short_term");
  expect(shift.fresh.map((a) => a.id)).toEqual(["new"]);
  expect(shift.freshPercent).toBe(25);
  expect(shift.constant.map((a) => a.id)).toEqual(["old", "old2"]);
});

test("clock uses local hours and needs at least 10 plays", () => {
  const t = track("loop", "x", 2020);
  const plays = [...Array(9).fill(play(21, t)), play(8, track("other", "x", 2020))];
  const { clock } = buildReport(data({ recent: plays }), "long_term");
  expect(clock).toMatchObject({ peak: 21, playCount: 10, onRepeat: { name: "loop", count: 9 } });
  expect(buildReport(data({ recent: plays.slice(1) }), "long_term").clock).toBeNull();
});

test("genres are ranked when Spotify returns them", () => {
  const long_term = [artist("a", ["pop"]), artist("b", ["jazz", "pop"])];
  expect(buildReport(data({ artists: { ...empty, long_term } }), "long_term").genres).toEqual(["pop", "jazz"]);
});

test("movement compares with the year, and the year has none", () => {
  const artists = {
    short_term: [artist("b"), artist("new"), artist("a")],
    medium_term: [],
    long_term: [artist("a"), artist("b")],
  };
  const movement = (range) => buildReport(data({ artists }), range).movement.artists;
  expect([...movement("short_term")]).toEqual([["b", 1], ["new", "new"], ["a", -2]]);
  expect(movement("long_term")).toBeNull();
});
