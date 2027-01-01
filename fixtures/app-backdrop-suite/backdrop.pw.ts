import { expect, test } from "@playwright/test";
import { checkBackdrop, DRAWING_VIEWPORT } from "@gwenjs/plugin-conformance/backdrop";

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ viewport: DRAWING_VIEWPORT, deviceScaleFactor: density });

    test("the renderer draws the maps", async ({ page }) => {
      // The limit that the guide of the suite gives: each of its nine steps waits 5 s at most for its map.
      test.setTimeout(90_000);
      await page.goto("/");
      expect(await checkBackdrop(page, { density })).toEqual([]);
    });
  });
}
