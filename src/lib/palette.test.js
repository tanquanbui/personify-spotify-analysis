import { expect, test } from "vitest";
import { averageColor, contrastWithPaper, toInk } from "./palette";

test("every artwork color becomes a readable ink", () => {
  const colors = [[255, 240, 60], [120, 255, 200], [230, 120, 160], [40, 60, 200], [200, 180, 150], [30, 5, 5]];
  colors.forEach((rgb) => expect(contrastWithPaper(toInk(rgb))).toBeGreaterThanOrEqual(4.9));
});

test("black-and-white artwork has no ink of its own", () => {
  expect(toInk([128, 130, 127])).toBeNull();
  expect(averageColor([0, 0, 0, 255, 255, 255, 255, 255])).toBeNull();
});
