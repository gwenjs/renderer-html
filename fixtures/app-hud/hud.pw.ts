import { expect, test } from "@playwright/test";
import { checkHud, DRAWING_VIEWPORT } from "@gwenjs/plugin-conformance/hud";

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ viewport: DRAWING_VIEWPORT, deviceScaleFactor: density });

    test("the renderer shows the texts of the screen", async ({ page }) => {
      await page.goto("/");
      expect(await checkHud(page, { density })).toEqual([]);
    });
  });
}
