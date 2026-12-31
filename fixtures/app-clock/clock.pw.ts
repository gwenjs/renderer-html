import { expect, test } from "@playwright/test";
import { checkClock, DRAWING_VIEWPORT } from "@gwenjs/plugin-conformance/clock";

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ viewport: DRAWING_VIEWPORT, deviceScaleFactor: density });

    test("a sprite follows the speed of the game", async ({ page }) => {
      // A case that never ends takes 30 s to say so.
      test.setTimeout(90_000);
      await page.goto("/");
      expect(await checkClock(page, { density })).toEqual([]);
    });
  });
}
