import { expect, test } from "vitest";
import { chatter } from "./chatter";

test("the sidekick always has something to say, and never says undefined", () => {
  expect(chatter({ clock: null, eras: null, focus: null, shift: null, album: null })).toHaveLength(1);
  const lines = chatter({
    clock: { onRepeat: null, peak: 3 }, eras: { oldest: { name: "Old", album: { year: 1970 } } },
    focus: { leader: { name: "A", count: 2 } }, shift: { constant: [], fresh: [] }, album: { name: "B" },
  });
  expect(lines).toHaveLength(5);
  expect(lines.join()).not.toMatch(/undefined|null/);
});
