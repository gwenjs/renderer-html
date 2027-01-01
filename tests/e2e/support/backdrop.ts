/** Drives the game of `fixtures/app-backdrop`, and reads the pixels that the browser paints. */
import { crc32, deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { TileGrid, TilesLook } from "@gwenjs/schema";
import type { BackdropLab, Drawn } from "../../../fixtures/app-backdrop/src/plugins/lab.js";

export const GAME = { baseURL: "http://127.0.0.1:4193", viewport: { width: 400, height: 300 } };
type Pixel = readonly [red: number, green: number, blue: number, alpha: number];

/** A PNG in a `data:` url. */
function art(key: string, width: number, height: number, at: (x: number, y: number) => Pixel) {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  const rows = Array.from({ length: height }, (_, y) => [0, ...Array.from({ length: width }, (_one, x) => at(x, y)).flat()]);
  const parts = [chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.from(rows.flat()))), chunk("IEND", Buffer.alloc(0))];
  const file = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...parts]);
  return { kind: "image", key, url: `data:image/png;base64,${file.toString("base64")}` } as const;
}

export const SIDE = 16;
/** The tiles 1 to 8 of `PLAIN`, 4 on a row: each has one colour. */
export const COLOURS: readonly Pixel[] = [
  [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 0, 255],
  [0, 255, 255, 255], [255, 0, 255, 255], [255, 128, 0, 255], [128, 0, 255, 255],
];
export const [RED, GREEN, BLUE, CLEAR] = ["255,0,0,255", "0,255,0,255", "0,0,255,255", "0,0,0,0"];
const numberAt = (x: number, y: number): number => Math.floor(y / SIDE) * 4 + Math.floor(x / SIDE);
export const PLAIN = art("plain", 64, 32, (x, y) => COLOURS[numberAt(x, y)] ?? [0, 0, 0, 0]);
/** Greens of two kinds on the tiles 6, 8, 14 and 16. All the others are red: none of them is in `GREENS`. */
const green = art("green", 64, 64, (x, y) =>
  [5, 7, 13, 15].includes(numberAt(x, y)) ? [0, (x * 7 + y * 13 + ((x * y) % 5)) % 2 ? 220 : 100, 0, 255] : [255, 0, 0, 255],
);
/** Its left half is green, its right half is blue. */
export const HALVES = art("halves", 100, 40, (x) => (x < 50 ? [0, 255, 0, 255] : [0, 0, 255, 255]));

/** `columns` by `rows` tiles, all the same. */
export const block = (columns: number, rows: number, tile = 1): TileGrid => ({
  tiles: Array.from({ length: columns * rows }, () => tile),
  mapWidthTiles: columns,
  mapHeightTiles: rows,
});
export const BLOCK: TilesLook = { grid: block(4, 2), image: PLAIN, pixelated: true };
/** Wider than two chunks, not symmetric, with holes. */
export const DATA: TileGrid = {
  ...block(40, 30),
  tiles: Array.from({ length: 1200 }, (_, at) => (7 * (at % 40) + 3 * Math.floor(at / 40) + (at % 40) * Math.floor(at / 40)) % 9),
};
const greens = { ...block(200, 50), tiles: Array.from({ length: 10_000 }, (_, at) => [6, 8, 14, 16][(at * 7 + (at >> 3)) % 4] ?? 6) };

/** What covers the view at any place, with no red and nothing clear. */
export const COVERS = {
  hard: { maps: [{ grid: greens, image: green, pixelated: true, at: [-1607.3, -388.3] }] },
  smooth: { maps: [{ grid: greens, image: green, at: [-1607.3, -388.3] }] },
  scenery: { scenery: [{ image: art("dots", 5, 7, (x, y) => [0, x * 50, y * 30, 255]), repeat: "both", at: [-7.3, 11.7] }] },
} as const satisfies Record<string, Drawn>;

export const call = <K extends keyof BackdropLab>(page: Page, name: K, ...args: Parameters<BackdropLab[K]>): Promise<Awaited<ReturnType<BackdropLab[K]>>> =>
  page.evaluate(
    async ([key, values]) => {
      const run: unknown = globalThis.__backdrops[key];
      if (typeof run !== "function") throw new Error(`no ${key}`);
      return run(...values);
    },
    [name, args] as const,
  );

export async function start(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForFunction(() => globalThis.__backdrops?.drawn !== undefined);
}

/** Makes an actor, once its pictures are decoded in the page. */
export async function add(page: Page, drawn: Drawn): Promise<number> {
  const urls = [...(drawn.maps ?? []), ...(drawn.scenery ?? [])].map(({ image }) => image.url);
  const decode = (all: string[]) => Promise.all(all.map((src) => Object.assign(new Image(), { src }).decode()));
  await page.evaluate(decode, urls);
  const id = await call(page, "add", drawn);
  await call(page, "drawn");
  return id;
}

/** The screen, once the last change is on it. Where the page paints nothing, it is clear. */
async function screen(page: Page): Promise<string> {
  await call(page, "drawn");
  return (await page.screenshot({ omitBackground: true })).toString("base64");
}

/** The pixels of the screen: one `r,g,b,a` for each point. */
export async function pixelsAt(page: Page, points: readonly (readonly [x: number, y: number])[]): Promise<string[]> {
  return page.evaluate(
    async ([data, asked]) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      context?.drawImage(bitmap, 0, 0);
      return asked.map(([x, y]) => `${context?.getImageData(Math.floor(x), Math.floor(y), 1, 1).data.join()}`);
    },
    [await screen(page), points] as const,
  );
}

/** With the camera at each fraction of a place: how many pixels of the screen have red, or are clear. */
async function sweep(page: Page, zoom: number, turn: number): Promise<string[]> {
  const seen: string[] = [];
  for (const fraction of [0, 0.25, 1 / 3, 0.5]) {
    await call(page, "look", [13 + fraction, 5 + fraction, zoom, turn]);
    const bad = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      context?.drawImage(bitmap, 0, 0);
      // The marks of the other layers are at the left.
      const left = 41 * devicePixelRatio;
      const pixels = context?.getImageData(left, 0, bitmap.width - left, bitmap.height).data ?? [];
      let count = 0;
      for (let at = 0; at < pixels.length; at += 4) if (pixels[at] > 0 || pixels[at + 3] < 255) count += 1;
      return pixels.length > 0 ? count : -1;
    }, await screen(page));
    if (bad !== 0) seen.push(`camera + ${fraction.toFixed(2)}: ${bad}`);
  }
  return seen;
}

/** The tiles hold together, and show nothing of their neighbours in the picture. */
export function seamTests(): void {
  for (const [name, turn, density] of [
    ["hard", 0, 1], ["hard", 0, 1.5], ["hard", 0, 2], ["smooth", 0, 1.5], ["scenery", 0, 1.5],
    ["hard", 0.5, 2], ["smooth", Math.PI / 4, 1.5], ["scenery", -2, 1],
  ] as const)
    test.describe(`at a density of ${density}, the camera turned by ${turn.toFixed(1)}`, () => {
      test.use({ deviceScaleFactor: density });
      // A test for each zoom: on the machine of the CI, the six of them in one took 20 s of its 30.
      for (const zoom of [0.75, 1, 1.25, 1.5, 2, 3.7])
        test(`${name} tiles or pictures at zoom ${zoom} show no background and no neighbour`, async ({ page }) => {
          await start(page);
          await add(page, COVERS[name]);
          expect(await sweep(page, zoom, turn)).toEqual([]);
        });
    });
}

/** What the map `DATA`, with its corner at (-320, -240), has at a place of the world. */
const tileAt = (x: number, y: number): string => {
  const at = Math.floor((y + 240) / SIDE) * 40 + Math.floor((x + 320) / SIDE);
  return (COLOURS[(DATA.tiles[at] ?? 0) - 1] ?? [0, 0, 0, 0]).join();
};
export const WORLD = { maps: [{ ...BLOCK, grid: DATA, at: [-320, -240] }] } as const;

export function viewportTests(): void {
  for (const density of [1, 2])
    test.describe(`two viewports, at a density of ${density}`, () => {
      test.use({ deviceScaleFactor: density });
      test("each shows the map with its camera, and nothing out of its pixels. One that leaves gives back its canvas", async ({ page }) => {
        await start(page);
        await add(page, WORLD);
        await call(page, "split", { main: { x: 0, y: 0, width: 0.3, height: 1 }, right: { x: 0.3, y: 0.5, width: 0.7, height: 0.5 } });
        await call(page, "look", [8, 8, 1], "main");
        await call(page, "look", [-100, 40, 2], "right");
        const points: [x: number, y: number][] = [];
        const wanted: string[] = [];
        for (let x = 47; x < 400; x += 9)
          for (let y = 2; y < 300; y += 9) {
            points.push([(x + 0.5) * density, (y + 0.5) * density]);
            // The middle of `main` is (60, 150). The one of `right` is (260, 225).
            if (x < 120) wanted.push(tileAt(x + 0.5 - 60 + 8, y + 0.5 - 150 + 8));
            else wanted.push(y < 150 ? CLEAR : tileAt((x + 0.5 - 260) / 2 - 100, (y + 0.5 - 225) / 2 + 40));
          }
        expect(await pixelsAt(page, points)).toEqual(wanted);
        const canvases = await page.locator("canvas").elementHandles();
        expect(canvases).toHaveLength(2);
        await call(page, "split", { right: undefined });
        await call(page, "drawn");
        const widths = await Promise.all(canvases.map((one) => one.evaluate((canvas) => (canvas instanceof HTMLCanvasElement ? canvas.width : -1))));
        expect(widths).toEqual([120 * density, 0]);
      });
    });
}
