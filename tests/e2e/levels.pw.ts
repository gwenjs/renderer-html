/** The pictures between two levels (#74). Real build, real Chromium, the pictures it paints. */
import { expect, test } from "@playwright/test";
import { colorsAt, film, VIEWPORT } from "./support/pixels.js";
import type { Point } from "./support/pixels.js";

const LEVELS = "http://127.0.0.1:4189/";
const [RED, BLUE, WHITE] = ["255 0 0", "0 0 255", "255 255 255"];
/** In the wall of the meadow and in the one of the cave, then in their heroes. */
const POINTS: Point[] = [[-250, 20], [250, 20], [-280, 120], [220, 120]];
const MEADOW = [RED, WHITE, RED, WHITE];
const CAVE = [WHITE, BLUE, WHITE, BLUE];

test("from one level to the next, no picture has an empty world, and none has the two levels", async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto(LEVELS);
  await expect.poll(() => colorsAt(page, POINTS)).toEqual(MEADOW);
  const stop = await film(page, POINTS);
  for (const [to, level] of [["cave", CAVE], ["meadow", MEADOW], ["cave", CAVE], ["meadow", MEADOW]] as const) {
    await page.evaluate((door) => void (globalThis.__door = door), to);
    await expect.poll(() => colorsAt(page, POINTS)).toEqual(level);
  }
  const seen = await stop();
  const drawn = (meadow: string | undefined, cave: string | undefined) => (meadow === RED ? "meadow" : "") + (cave === BLUE ? "cave" : "");
  const changes = seen.map(([a, b, c, d]) => `${drawn(a, b)}:${drawn(c, d)}`).filter((one, i, all) => one !== all[i - 1]);
  // The hero of the next level can miss the first picture, when it has no step (gwen#2130). An old hero cannot.
  const whole = changes.filter((one, i) => !["meadow:", "cave:"].includes(one) || changes[i - 1]?.startsWith(one));
  expect([...new Set(whole)].sort()).toEqual(["cave:cave", "meadow:meadow"]);
});
