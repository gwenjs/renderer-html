/** The boxes of a level that a push keeps asleep (gwenjs/gwen#2260). Real build, real Chromium, the pictures it paints. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { colorsAt, film, VIEWPORT } from "./support/pixels.js";
import type { Point } from "./support/pixels.js";

const LEVELS = "http://127.0.0.1:4189/";
const [RED, BLUE, WHITE] = ["255 0 0", "0 0 255", "255 255 255"];
/** In the crate of the meadow and in the one of the cave. */
const CRATES: Point[] = [[-280, 180], [220, 180]];
/** In the box that the guard of the meadow makes when its level wakes. */
const GUARD: Point[] = [[-220, 180]];
const [IN_MEADOW, IN_CAVE] = [[RED, WHITE], [WHITE, BLUE]];

/** Take a door in the next update of the game. */
const go = (page: Page, to: "meadow" | "cave", verb: "push" | "back") =>
  page.evaluate((next) => void Object.assign(globalThis, next), { __door: to, __verb: verb });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto(LEVELS);
  await expect.poll(() => colorsAt(page, CRATES)).toEqual(IN_MEADOW);
});

test("a push from a level that is kept asleep, and the back to it: each picture has one box, of the old level or of the new one", async ({
  page,
}) => {
  const stop = await film(page, CRATES);
  for (const [to, verb, seen] of [["cave", "push", IN_CAVE], ["meadow", "back", IN_MEADOW]] as const) {
    await go(page, to, verb);
    await expect.poll(() => colorsAt(page, CRATES)).toEqual(seen);
  }
  const pictures = (await stop()).map((one) => one.join(" | "));
  expect(pictures.filter((one, i) => one !== pictures[i - 1])).toEqual([IN_MEADOW, IN_CAVE, IN_MEADOW].map((one) => one.join(" | ")));
});

test("a box that an actor makes while its level wakes is seen", async ({ page }) => {
  await go(page, "cave", "push");
  await expect.poll(() => colorsAt(page, CRATES)).toEqual(IN_CAVE);
  expect(await colorsAt(page, GUARD)).toEqual([WHITE]);
  await go(page, "meadow", "back");
  await expect.poll(() => colorsAt(page, CRATES)).toEqual(IN_MEADOW);
  await expect.poll(() => colorsAt(page, GUARD), { timeout: 2000 }).toEqual([RED]);
});
