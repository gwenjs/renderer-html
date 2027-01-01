/** An SVG in copies, in Chromium: the file as it is, and nothing written when the camera comes nearer (#145). */
import { expect, test } from "@playwright/test";
import { black, spawn, start } from "./support/walls.js";

test("Chromium paints the file itself, and a zoom writes nothing on it", async ({ page }) => {
  await start(page);
  await spawn(page, [["wall", { image: black(40, 20), w: 80, h: 40, repeat: [40, 20] }, [0, 0]]]);
  const found = await page.evaluate(async () => {
    const el = [...document.querySelectorAll<HTMLElement>("[data-gwen-slot] *")].find((one) => one.style.backgroundImage);
    if (!el) throw new Error("no wall");
    let writes = 0;
    new MutationObserver(() => (writes += 1)).observe(el, { attributeFilter: ["style"] });
    for (let i = 1; i <= 30; i += 1) {
      globalThis.__images?.camera(1 + i / 10);
      await new Promise((done) => requestAnimationFrame(done));
    }
    return { painted: el.style.backgroundImage.replace(/\(.*/, ""), writes };
  });
  expect(found).toEqual({ painted: "url", writes: 0 });
});
