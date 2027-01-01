/** An SVG drawn in copies, in WebKit: no line between two copies, and none at the sides of the box. */
import { expect, test } from "@playwright/test";
import { VIEWPORT } from "./support/pixels.js";
import { black, ref, spawn, start, wrong } from "./support/walls.js";

/** On the screen at a zoom of 2 too, far enough from each other to read what is around. */
const WALLS = {
  "two copies by two": { at: [-150, -50], w: 80, h: 40, repeat: [40, 20], image: black(300, 150) },
  "a larger file": { at: [0, -50], w: 80, h: 40, repeat: [40, 20], image: black(600, 300) },
  "the last copies cut": { at: [150, -50], w: 90, h: 50, repeat: [40, 20], image: black(600, 300) },
  "small copies": { at: [-150, 50], w: 70, h: 70, repeat: [7, 7], image: black(90, 90) },
  "the size of the file": { at: [0, 50], w: 80, h: 40, repeat: [40, 20], image: black(40, 20) },
  "a file with an address and no size": { at: [150, 50], w: 80, h: 40, repeat: [40, 20], image: ref("/wall.svg?v=2") },
  "with a tint": { at: [-250, -50], w: 80, h: 40, repeat: [40, 20], image: black(300, 150), tint: "#888888" },
} as const;

const WHOLE = [1, 2];
const BETWEEN = [1.01, 1.125, 1.37, 1.77];

for (const density of [1, 2, 3]) {
  test.describe(`at a density of ${density}`, () => {
    test.use({ deviceScaleFactor: density, viewport: VIEWPORT });

    test("an SVG in copies covers its whole box, with no line between two copies, at each zoom", async ({ page }) => {
      await start(page);
      await spawn(page, Object.entries(WALLS).map(([name, { at, ...look }]) => [name, look, at]));
      const found: Record<string, unknown> = {};
      const wanted: Record<string, unknown> = {};
      for (const zoom of [...WHOLE, ...BETWEEN]) {
        await page.evaluate((by) => globalThis.__images?.camera(by), zoom);
        for (const [name, { lines, holes, around }] of Object.entries(await wrong(page, WALLS, zoom))) {
          // Between two whole zooms, WebKit leaves a pixel alone at the corner of some copies, of a PNG too.
          const key = `${name}, zoom ${zoom}`;
          found[key] = WHOLE.includes(zoom) ? { lines, holes, around } : { lines, around };
          wanted[key] = WHOLE.includes(zoom) ? { lines: 0, holes: 0, around: 0 } : { lines: 0, around: 0 };
        }
      }
      expect(found).toEqual(wanted);
    });
  });
}

test("only an SVG in copies is painted another way: a PNG, an SVG in one piece and a part of one keep theirs", async ({ page }) => {
  await start(page);
  const wall = ref("/wall.svg?v=2");
  await spawn(page, [
    ["png", { image: ref("/wide.png"), repeat: [40, 20], w: 80 }, [-150, 0]],
    ["one piece", { image: wall, w: 80 }, [0, 0]],
    ["part", { image: wall, frame: [0, 0, 40, 20], repeat: [40, 20], w: 80 }, [150, 0]],
    ["copies", { image: wall, repeat: [40, 20], w: 80 }, [0, 100]],
  ]);
  const painted = page.locator("[data-gwen-slot] *").evaluateAll((all) =>
    all.flatMap((el) => (el instanceof HTMLElement && el.style.backgroundImage ? [el.style.backgroundImage] : [])),
  );
  expect((await painted).map((file) => file.replace(/\(.*/, ""))).toEqual(["url", "url", "url", "-webkit-cross-fade"]);
});
