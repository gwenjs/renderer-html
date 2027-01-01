/** In WebKit, the pictures with a tint after a loss of the canvases that is made by hand (#159). */
import { expect, test } from "@playwright/test";
import { loseCanvases, noteCanvases } from "./support/loss.js";
import { apart } from "./support/pixels.js";
import { BIG, change, now, ORANGE, SOFT, spawn, start, VIEWPORT } from "./support/tints.js";

test.use({ deviceScaleFactor: 1, viewport: VIEWPORT });
test.beforeEach(async ({ page, baseURL }) => {
  await noteCanvases(page);
  await start(page, baseURL);
});

const canvases = '[data-gwen-slot] canvas';

for (const [name, look] of Object.entries({ smooth: BIG, pixelated: { ...BIG, pixelated: true }, "half clear": { ...SOFT, w: 96 } }))
  test(`a ${name} tinted picture has the same pixels after two losses, with no change of the game`, async ({ page }) => {
    const empty = await now(page);
    await spawn(page, { ...look, tint: ORANGE });
    const whole = await now(page);
    expect((await apart(page, whole, empty)).max).toBeGreaterThan(100);
    await expect(page.locator(canvases), "drawn by a canvas").toHaveCount(1);
    for (const loss of [1, 2]) {
      await loseCanvases(page);
      expect(await apart(page, await now(page), whole), `after ${loss} losses`).toEqual({ max: 0, pixels: 0 });
    }
  });

test("a picture that was hidden during the loss has its pixels when it is shown", async ({ page }) => {
  await spawn(page, { ...BIG, tint: ORANGE });
  const whole = await now(page);
  await change(page, { visible: false });
  await now(page);
  await loseCanvases(page);
  await change(page, { visible: true });
  expect(await apart(page, await now(page), whole)).toEqual({ max: 0, pixels: 0 });
});
