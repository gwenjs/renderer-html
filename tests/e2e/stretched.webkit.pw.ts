/** In WebKit, a tint is drawn by the size of the picture on the screen: the page that stretches the game counts (#101). */
import { expect, test } from "@playwright/test";
import { giveCss, open, settle } from "./support/stretched.js";
import { BIG, ORANGE } from "./support/tints.js";

test("a tinted part gets its file when the page makes it smaller than its file, and a canvas when it enlarges it", async ({ page }) => {
  // Three pixels of the game for one of the file, and 0.6 of the screen at density 2: on its width, then on its height.
  await open(page, "?640x360", "left: 0; top: 0; width: 64px; height: 360px");
  await page.evaluate(async (look) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    canvas.getContext("2d")?.fillRect(0, 0, 64, 64);
    await window.stretchedLab?.draw({ ...look, image: { kind: "image", key: "black", url: canvas.toDataURL() } });
  }, { ...BIG, tint: ORANGE } as const);
  const canvases = page.locator('[data-gwen-layer$="gwen:visual"] canvas');
  await settle(page, 40);
  await expect(page.locator('[data-gwen-layer$="gwen:visual"] [data-gwen-slot]')).toHaveCount(1);
  await expect(canvases).toHaveCount(0);
  await giveCss(page, "left: 0; top: 0; width: 640px; height: 36px");
  await settle(page, 40);
  await expect(canvases).toHaveCount(0);
  await giveCss(page, "left: 0; top: 0; width: 1280px; height: 720px");
  await expect(canvases).toHaveCount(1);
});
