// Vibe and forecast: plain arithmetic on the user's own charts, run in their
// browser and never sent anywhere. Spotify forbids using its data for machine
// learning, and no longer offers mood or energy figures, so neither is used.

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

// ── Vibe ────────────────────────────────────────────────────────────────────
// Maps a measurement onto 0–100, where `middle` lands on 50. The three anchors
// are our own judgement of what counts as low, typical, and high.
function place(value, low, middle, high) {
  const half = value < middle ? (value - middle) / (middle - low) : (value - middle) / (high - middle);
  return Math.round(50 + 50 * clamp(half, -1, 1));
}

// How far from the middle a trait must be before it may name the vibe
const NOTABLE = 15;
const NIGHT = [21, 22, 23, 0, 1, 2, 3, 4];

const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

// Each trait: position 0–100 between two ends, with words for either end.
function measureTraits({ tracks, focus, shift, clock }, thisYear) {
  const traits = [];

  if (shift) {
    traits.push({
      id: "discovery", ends: ["Loyal", "Curious"], position: place(shift.freshPercent, 0, 25, 60),
      names: [["steadfast", "loyalist"], ["restless", "explorer"]],
      evidence: `${shift.freshPercent}% of this month's artists are new to your charts`,
    });
  }

  const ages = tracks.filter((t) => t.album.year).map((t) => Math.max(0, thisYear - t.album.year));
  if (ages.length >= 5) {
    const age = median(ages);
    traits.push({
      id: "era", ends: ["Of the moment", "Nostalgic"], position: place(age, 0, 8, 25),
      names: [["fresh-eared", "trendspotter"], ["nostalgic", "time traveler"]],
      evidence: age ? `half your songs are ${age} or more years old` : "most of your songs came out this year",
    });
  }

  if (clock) {
    const plays = NIGHT.reduce((sum, hour) => sum + clock.hours[hour], 0);
    const share = Math.round((plays / clock.playCount) * 100);
    traits.push({
      id: "hours", ends: ["Daylight", "After dark"], position: place(share, 0, 35, 80),
      names: [["daylight", "day tripper"], ["midnight", "night owl"]],
      evidence: `${share}% of your latest plays came between 9pm and 5am`,
    });
  }

  if (focus && focus.trackCount >= 5) {
    traits.push({
      id: "spread", ends: ["Devoted", "Wide-ranging"],
      position: place(focus.artistCount / focus.trackCount, 0.2, 0.6, 1),
      names: [["devoted", "superfan"], ["wandering", "roamer"]],
      evidence: `${focus.artistCount} different artists lead your top ${focus.trackCount} songs`,
    });
  }
  return traits;
}

const strength = (t) => Math.abs(t.position - 50);
const byStrength = (traits) => [...traits].sort((a, b) => strength(b) - strength(a));

// The most pronounced trait gives the noun and the runner-up the adjective.
export function nameVibe(traits) {
  const words = (t) => t.names[t.position < 50 ? 0 : 1];
  const [first, second] = byStrength(traits);
  if (strength(first) < NOTABLE) return "an all-rounder";
  return strength(second) >= NOTABLE ? `a ${words(second)[0]} ${words(first)[1]}` : `a ${words(first)[1]}`;
}

export function findVibe(report, now = new Date()) {
  const traits = measureTraits(report, now.getFullYear());
  if (traits.length < 2) return null; // one trait isn't a personality

  return { title: nameVibe(traits), traits, evidence: byStrength(traits).slice(0, 2).map((t) => t.evidence) };
}

// ── Forecast ────────────────────────────────────────────────────────────────
// Recent rank counts most, longer ranges steady it, and the change between the
// last 4 weeks and 6 months nudges it. A one-month spike can't beat a lasting #1.
const standing = (rank) => (rank === undefined ? 0 : Math.max(0, 50 - rank) / 50);
const STEADY = 3; // moves smaller than this many places are noise

export function forecast(lists) {
  const recent = lists.short_term || [];
  const half = lists.medium_term || [];
  if (!recent.length || !half.length) return null;
  const ranksOf = (list) => new Map((list || []).map((item, i) => [item.id, i]));
  const [medium, long] = [ranksOf(half), ranksOf(lists.long_term)];

  const next = recent
    .map((item, rank) => {
      const before = medium.get(item.id);
      const [s, m, l] = [standing(rank), standing(before), standing(long.get(item.id))];
      const climbed = before === undefined ? null : before - rank;
      let trend = "steady";
      if (climbed === null) trend = "new";
      else if (climbed >= STEADY) trend = "rising";
      else if (climbed <= -STEADY) trend = "easing";
      return { item, trend, now: rank + 1, before: before === undefined ? null : before + 1,
        score: 0.6 * s + 0.3 * m + 0.1 * l + 0.25 * (s - m) };
    })
    .sort((a, b) => b.score - a.score);

  // Big over six months, gone from the last four weeks
  const current = ranksOf(recent);
  const fading = half.slice(0, 15).filter((item) => !current.has(item.id));
  return { next, fading };
}
