import { expect, test } from "@playwright/test";
import { checkDrawing, DRAWING_VIEWPORT } from "@gwenjs/plugin-conformance/drawing";

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ viewport: DRAWING_VIEWPORT, deviceScaleFactor: density });

    test("the renderer draws the boxes", async ({ page }) => {
      await page.goto("/");
      expect(await checkDrawing(page, { density })).toEqual([]);
    });
  });
}
