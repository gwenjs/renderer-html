/** Walls made of copies of an SVG, in a built game, and the lines between two copies read on the screen of WebKit. */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "../../../src/visual.js";

export interface Wall extends ImageLook {
  readonly at: readonly [x: number, y: number];
  readonly w: number;
  readonly h: number;
}

export const svg = (w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}"/></svg>`;
export const ref = (url: string) => ({ kind: "image", key: url, url }) as const;
export const black = (w: number, h: number) => ref(`data:image/svg+xml,${encodeURIComponent(svg(w, h))}`);

/**
 * For each wall, in its box: the rows and the columns of the screen with a line, a quarter of their pixels not black,
 * then the pixels that are not black. And the ones that are not white around it.
 */
export async function wrong(page: Page, all: Readonly<Record<string, Wall>>, zoom: number) {
  // The screen of a busy machine can be one frame late: first, a wall has the size of this zoom.
  const wall = page.locator("[data-gwen-slot] *").filter({ visible: true }).first();
  await expect.poll(async () => (await wall.boundingBox())?.width, "the camera moved").toBeCloseTo((Object.values(all)[0]?.w ?? 0) * zoom, 1);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const picture = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ picture: data, walls, scale }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true });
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
    { picture, walls: Object.entries(all), scale: zoom },
  );
}

export async function start(page: Page): Promise<void> {
  // It says no size: the loader gives it one, of whole pixels.
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 90"><rect width="40" height="90"/></svg>`;
  await page.route("**/wall.svg?v=2", (route) => route.fulfill({ body, contentType: "image/svg+xml" }));
  await page.goto("http://127.0.0.1:4188/");
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs").toBe(true);
}
export const spawn = (page: Page, looks: [name: string, look: ImageLook, at: readonly [number, number]][]) =>
  page.evaluate(async (all) => {
    for (const [name, look, at] of all) {
      await globalThis.__images?.preload(look.image);
      globalThis.__images?.spawn(name, look, at);
    }
  }, looks);
