import { expect, test } from "vitest";
import { findVibe, forecast } from "./taste";

// ── Sample data ─────────────────────────────────────────────────────────────
const list = (...ids) => ids.map((id) => ({ id, name: id }));
const hours = (at, plays) => Object.assign(Array(24).fill(0), { [at]: plays });
const now = new Date(2026, 5, 1);
const report = (over) => ({
  tracks: Array(10).fill({ album: { year: 2018 } }), // median age 8: the middle
  focus: { artistCount: 6, trackCount: 10 },
  shift: { freshPercent: 25 },
  clock: { hours: hours(12, 13).map((n, h) => (h === 22 ? 7 : n)), playCount: 20 }, // 35% at night
  ...over,
});

// ── Vibe ────────────────────────────────────────────────────────────────────
test("typical listening is an all-rounder, at the middle of every scale", () => {
  const vibe = findVibe(report(), now);
  expect(vibe.title).toBe("an all-rounder");
  expect(vibe.traits.map((t) => t.position)).toEqual([50, 50, 50, 50]);
});

test("the strongest trait is the noun and the second the adjective", () => {
  const night = { hours: hours(2, 20), playCount: 20 };
  expect(findVibe(report({ clock: night }), now).title).toBe("a night owl");
  expect(findVibe(report({ clock: night, shift: { freshPercent: 45 } }), now).title).toBe("a restless night owl");
});

test("positions stay on the scale, and too little data gives no vibe", () => {
  const old = Array(5).fill({ album: { year: 1950 } });
  expect(findVibe(report({ tracks: old }), now).traits.find((t) => t.id === "era").position).toBe(100);
  expect(findVibe({ tracks: [], focus: null, shift: null, clock: null }, now)).toBeNull();
});

// ── Forecast ────────────────────────────────────────────────────────────────
test("a lasting favorite beats a one-month spike, and trends are labelled", () => {
  const { next, fading } = forecast({
    short_term: list("spike", "steady", "climber", "slipper"),
    medium_term: list("steady", "slipper", "gone", "x", "y", "z", "climber"),
    long_term: list("steady"),
  });
  expect(next[0].item.id).toBe("steady");
  expect(Object.fromEntries(next.map((n) => [n.item.id, n.trend]))).toEqual({
    spike: "new", steady: "steady", climber: "rising", slipper: "steady",
  });
  expect(fading.map((a) => a.id)).toEqual(["gone", "x", "y", "z"]);
});

test("no forecast without both recent and longer history", () => {
  expect(forecast({ short_term: [], medium_term: list("a"), long_term: [] })).toBeNull();
  expect(forecast({ short_term: list("a"), medium_term: [], long_term: [] })).toBeNull();
});
