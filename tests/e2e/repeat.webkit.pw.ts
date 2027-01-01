/** An SVG drawn in copies, in WebKit: no line between two copies, and none at the sides of the box. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "../../src/visual.js";
import { VIEWPORT } from "./support/pixels.js";

const svg = (w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}"/></svg>`;
const ref = (url: string) => ({ kind: "image", key: url, url }) as const;
const black = (w: number, h: number) => ref(`data:image/svg+xml,${encodeURIComponent(svg(w, h))}`);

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

/**
 * For each wall, in its box: the rows and the columns of the screen with a line, a quarter of their pixels not black,
 * then the pixels that are not black. And the ones that are not white around it.
 */
async function wrong(page: Page, zoom: number) {
  // The screen of a busy machine can be one frame late: first, a wall has the size of this zoom.
  const wall = page.locator("[data-gwen-slot] *").filter({ visible: true }).first();
  await expect.poll(async () => (await wall.boundingBox())?.width, "the camera moved").toBeCloseTo(80 * zoom, 1);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const picture = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ picture: data, walls, scale }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
      if (context === null) throw new Error("no 2d context");
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const unit = scale * devicePixelRatio;
      const found = walls.map(([name, { at, w, h }]) => {
        const [left, top] = [width / 2 + (at[0] - w / 2) * unit, height / 2 + (at[1] - h / 2) * unit];
        const [right, bottom] = [left + w * unit, top + h * unit];
        // At some zooms, a side is in the middle of a pixel, which is then grey: not read.
        const [x0, y0, x1, y1] = [Math.ceil(left), Math.ceil(top), Math.floor(right), Math.floor(bottom)];
        const columns = new Map<number, number>();
        const rows = new Map<number, number>();
        let [holes, around] = [0, 0];
        for (let y = y0 - 8; y < y1 + 8; y += 1)
          for (let x = x0 - 8; x < x1 + 8; x += 1) {
            const red = pixels[(y * width + x) * 4] ?? 0;
            if (x >= x0 && x < x1 && y >= y0 && y < y1) {
              if (red <= 2) continue;
              holes += 1;
              columns.set(x, (columns.get(x) ?? 0) + 1);
              rows.set(y, (rows.get(y) ?? 0) + 1);
            } else if (x < x0 - 1 || x > x1 || y < y0 - 1 || y > y1) around += red < 253 ? 1 : 0;
          }
        const lines =
          [...columns.values()].filter((count) => count * 4 > y1 - y0).length +
          [...rows.values()].filter((count) => count * 4 > x1 - x0).length;
        return [name, { lines, holes, around }] as const;
      });
      return Object.fromEntries(found);
    },
    { picture, walls: Object.entries(WALLS), scale: zoom },
  );
}
const WHOLE = [1, 2];
const BETWEEN = [1.01, 1.125, 1.37, 1.77];

async function start(page: Page): Promise<void> {
  // It says no size: the loader gives it one, of whole pixels.
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 90"><rect width="40" height="90"/></svg>`;
  await page.route("**/wall.svg?v=2", (route) => route.fulfill({ body, contentType: "image/svg+xml" }));
  await page.goto("http://127.0.0.1:4188/");
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs").toBe(true);
}
const spawn = (page: Page, looks: [name: string, look: ImageLook, at: readonly [number, number]][]) =>
  page.evaluate(async (all) => {
    for (const [name, look, at] of all) {
      await globalThis.__images?.preload(look.image);
      globalThis.__images?.spawn(name, look, at);
    }
  }, looks);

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
        for (const [name, { lines, holes, around }] of Object.entries(await wrong(page, zoom))) {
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
