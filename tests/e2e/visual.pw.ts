/** What `useBox` paints (#62). Real build of a game with no layer in its config, real Chromium, pixels. */
import { expect, test } from "@playwright/test";
import { painted, VIEWPORT } from "./support/pixels.js";

const VISUAL = "http://127.0.0.1:4187/";

const RED = "255 0 0";
const WHITE = "255 255 255";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto(VISUAL);
  const drawn = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll("[data-gwen-slot] > div")].filter((box) =>
          box.checkVisibility({ visibilityProperty: true }),
        ).length,
    );
  // The box of the kit is not one of these: only its own test fails when it is not there.
  await expect.poll(drawn, "the boxes of the game, without the hidden one").toBeGreaterThanOrEqual(10);
});

test("size and anchor, about (0, 0) at the centre of the screen, with no layer in the config", async ({ page }) => {
  const found = await painted(page, [[0, 0], [100, 0], [200, 0]]);
  expect(found.map(({ box }) => box)).toEqual(["40x20@-20,-10", "40x20@100,0", "40x20@180,-20"]);
});

test("a box turns and scales with its actor about its anchor, and half a unit is not rounded", async ({ page }) => {
  const found = await painted(page, [[300, 40], [-100, 0]]);
  expect(found.map(({ box }) => box)).toEqual(["20x80@280,0", "20x50@-110,-25"]);
});

test("an installed kit that draws with #gwen/visual and names no renderer is drawn by this one", async ({ page }) => {
  const [coin] = await painted(page, [[400, 0]]);
  expect(coin?.box).toBe("40x20@380,-10");
});

test("round, opacity and visible", async ({ page }) => {
  const [round, half, hidden] = await painted(page, [[-200, 0], [-300, 0], [-400, 0]]);
  expect(round).toEqual({ box: "60x60@-230,-30", along: [RED, RED, RED], corner: WHITE });
  expect(half?.box).toBe("60x60@-330,-30");
  expect(half?.corner).toMatch(/^255 12[78] 12[78]$/);
  expect(hidden?.box).toBe("nothing");
});

test("a higher order is in front, 0.5 between 0 and 1", async ({ page }) => {
  const [stack] = await painted(page, [[0, 200]]);
  expect(stack).toEqual({ box: "60x60@-30,170", along: [RED, "0 255 0", "0 0 255"], corner: "0 0 255" });
});
