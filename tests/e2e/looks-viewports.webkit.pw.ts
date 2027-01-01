/** The looks in two viewports, in WebKit. */
import { expect, test } from "@playwright/test";
import { looksViewportsTests } from "./support/looks-viewports.js";
import { BIG, open, ORANGE, settle, spawn } from "./support/tints.js";

looksViewportsTests();

// Safari on a phone has little memory for canvases, and waits long before it collects one.
test("a viewport that leaves gives back the canvases of its tinted pictures at once", async ({ page, baseURL }) => {
  await open(page, baseURL);
  await page.evaluate(() => globalThis.__images?.cut(true));
  await spawn(page, { ...BIG, tint: ORANGE });
  await settle(page, 5);
  const widths = await page.evaluate(() => {
    const [first, right] = ['$="gwen:visual"', '$=":right"'].map((end) => document.querySelector<HTMLCanvasElement>(`[data-gwen-layer${end}] canvas`));
    const before = [first?.width, right?.width];
    globalThis.__images?.cut(false);
    return [before, [first?.width, right?.width]];
  });
  expect(widths).toEqual([[32, 32], [32, 0]]);
});
