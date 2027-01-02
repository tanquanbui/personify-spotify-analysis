import { beforeEach, expect, test, vi } from "vitest";

// ── Fake Spotify ────────────────────────────────────────────────────────────
vi.mock("./spotify", async (original) => ({ ...(await original()), spotifyGet: vi.fn() }));
const { spotifyGet, SpotifyApiError } = await import("./spotify");
const { buildDeck, findCollaborators, loadCandidates, pickSuggestions } = await import("./suggest");

// ── Sample data ─────────────────────────────────────────────────────────────
const person = (id) => ({ id, name: id.toUpperCase(), genres: [] });
const track = (id, artists, name = id, year = 2020) => ({
  id, name, url: "", artists: artists.map(person), album: { id: `al-${id}`, year },
});
const raw = (id, artists) => ({ id, name: id, artists: artists.map(person), album: { release_date: "2020" } });
const ranges = (items) => ({ short_term: items, medium_term: items, long_term: items });
const data = {
  artists: ranges([person("fav")]),
  tracks: ranges([track("hit", ["fav", "guest"], "Hit")]),
  recent: [{ track: track("heard", ["fav"], "Heard") }],
};
const none = { deeper: [], collaborators: [], genres: [], releases: [] };
const now = new Date("2026-06-01T12:00:00Z");

beforeEach(() => {
  localStorage.clear();
  spotifyGet.mockReset();
});

// ── Choosing ────────────────────────────────────────────────────────────────
test("skips songs already played, including other versions, and repeats", () => {
  const tracks = [
    track("1", ["fav"], "Hit - 2011 Remaster"), track("2", ["fav"], "Heard (Live)"),
    track("3", ["fav"], "Fresh"), track("4", ["fav"], "Fresh (feat. Guest)"),
  ];
  const { deeper } = pickSuggestions(data, { ...none, deeper: [{ seed: person("fav"), tracks }] }, now);
  expect(deeper).toEqual([{ track: tracks[2], reason: "More from FAV" }]);
});

test("collaborators are unfamiliar artists, credited to someone familiar", () => {
  const found = [track("a", ["fav", "other"]), track("b", ["stranger", "stranger2"])];
  expect(findCollaborators(data, found)).toMatchObject([
    { id: "guest", via: "FAV", weight: 3 }, { id: "other", via: "FAV", weight: 1 },
  ]);
});

test("discoveries are led by new artists, two songs each at most", () => {
  const tracks = [track("a", ["fav", "guest"]), ...["b", "c", "d"].map((id) => track(id, ["guest"]))];
  const { discover } = pickSuggestions(
    data, { ...none, collaborators: [{ person: { ...person("guest"), via: "FAV" }, tracks }] }, now
  );
  expect(discover.map((p) => p.track.id)).toEqual(["b", "c"]);
});

test("releases must be recent, out already, and fully dated", () => {
  const album = (id, released) => ({ id, released, artists: [person("fav")] });
  const releases = [
    album("old", "2025-01-01"), album("new", "2026-05-20"), album("future", "2026-07-01"),
    album("vague", "2026"), album("new", "2026-05-20"),
  ];
  expect(pickSuggestions(data, { ...none, releases }, now).releases.map((a) => a.id)).toEqual(["new"]);
});

test("the deck alternates between lists and drops gaps", () => {
  const pick = (id) => ({ track: track(id, ["fav"]), reason: "r" });
  const release = { id: "r1", name: "R", released: "2026-05-20", artists: [person("fav")] };
  const deck = buildDeck({ discover: [pick("a"), pick("b")], deeper: [pick("c")], releases: [release] });
  expect(deck.map((c) => c.id)).toEqual(["a", "c", "r1", "b"]);
});

// ── Loading ─────────────────────────────────────────────────────────────────
const answer = async (path) =>
  path.includes("type=album") ? { albums: { items: [] } } : { tracks: { items: [raw("n", ["fav"]), raw("wrong", ["namesake"])] } };

test("drops namesakes and reuses the day's results", async () => {
  spotifyGet.mockImplementation(answer);
  const first = await loadCandidates(data, { now });
  expect(first.deeper[0].tracks.map((t) => t.id)).toEqual(["n"]);
  const calls = spotifyGet.mock.calls.length;
  await loadCandidates(data, { now });
  expect(spotifyGet).toHaveBeenCalledTimes(calls);
});

test("one failed search is skipped, but a limit stops at once", async () => {
  spotifyGet.mockImplementation(answer).mockRejectedValueOnce(new SpotifyApiError("bad", { status: 500 }));
  expect((await loadCandidates(data, { now })).deeper[0].tracks).toEqual([]);

  localStorage.clear();
  spotifyGet.mockReset().mockRejectedValue(new SpotifyApiError("limit", { status: 429 }));
  await expect(loadCandidates(data, { now })).rejects.toThrow("limit");
  expect(spotifyGet).toHaveBeenCalledTimes(1);
});

test("leaving the page stops the work and stores nothing", async () => {
  const stop = new AbortController();
  spotifyGet.mockImplementation(async (path) => { stop.abort(); return answer(path); });
  await expect(loadCandidates(data, { now, signal: stop.signal })).rejects.toThrow();
  expect(localStorage).toHaveLength(0);
});
