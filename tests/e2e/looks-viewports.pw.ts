/** The looks in two viewports, in Chromium. */
import { expect, test } from "@playwright/test";
import { looksViewportsTests } from "./support/looks-viewports.js";
import { BIG, open, ORANGE, settle, spawn, TURN } from "./support/tints.js";

looksViewportsTests();

// In Chromium, a tint follows the turn of the camera: the browser filters the picture again at each step of it.
test("a camera that turns in one viewport writes nothing on the tinted pictures of the other one", async ({ page, baseURL }) => {
  await open(page, baseURL);
  await page.evaluate(() => globalThis.__images?.cut(true));
  await spawn(page, { ...BIG, tint: ORANGE }, [0, 0], "hero", TURN);
  await settle(page, 5);
  const writes = await page.evaluate(async () => {
    const count: Record<string, number> = {};
    const observers = [...document.querySelectorAll('[data-gwen-layer*="gwen:visual"]')].map((layer) => {
      const name = layer.getAttribute("data-gwen-layer") ?? "";
      count[name] = 0;
      const observer = new MutationObserver((records) => void (count[name] = (count[name] ?? 0) + records.length));
      for (const slot of layer.querySelectorAll("[data-gwen-slot]")) observer.observe(slot, { attributes: true, subtree: true });
      return observer;
    });
    for (let step = 1; step <= 10; step += 1) {
      globalThis.__images?.camera(1, step / 20);
      await new Promise(requestAnimationFrame);
    }
    await new Promise((done) => setTimeout(done, 0));
    for (const observer of observers) observer.disconnect();
    return Object.entries(count).map(([name, all]) => [name.replace("renderer:html:", ""), all > 0]);
  });
  expect(writes).toEqual([["gwen:visual", true], ["gwen:visual:right", false]]);
});
