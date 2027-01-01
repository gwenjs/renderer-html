/** In WebKit, how the canvas of a tint is painted (#156): its bytes, read on the page itself. Real game, real WebKit. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { HexColor } from "../../src/visual.js";
import { change, settle, spawn, start, VIEWPORT } from "./support/tints.js";

/** 16 by 16 each. `FULL`: red, green and blue have each of the 256 values. `HOLES`: one pixel in two is clear. */
const FULL = [0, 0, 16, 16] as const;
const HOLES = [16, 0, 16, 16] as const;
const IMAGE = { kind: "image", key: "values", url: "/values.png" } as const;
const values = Array.from({ length: 256 }, (_, one) => [one, 255 - one, (one * 7) % 256, 255] as const);

/** The canvas of the only tinted picture: its size, and its bytes. */
const canvas = async (page: Page) => {
  await settle(page);
  return page.locator("[data-gwen-slot] canvas").evaluate((one) => {
    if (!(one instanceof HTMLCanvasElement)) throw new Error("No canvas.");
    const { width, height } = one;
    return { size: [width, height], bytes: [...(one.getContext("2d")?.getImageData(0, 0, width, height).data ?? [])] };
  });
};
/** The product of each value and of the colour, rounded to the nearest. */
const times = (pixels: readonly (readonly number[])[], tint: HexColor): number[] => {
  const by = [1, 3, 5].map((at) => Number.parseInt(tint.slice(at, at + 2), 16) / 255);
  return [...Uint8ClampedArray.from(pixels.flatMap((pixel) => pixel.map((value, at) => value * (by[at] ?? 1))))];
};

test.use({ viewport: VIEWPORT, deviceScaleFactor: 1 });
test.beforeEach(async ({ page, baseURL }) => {
  await start(page, baseURL);
  const file = await page.evaluate((all) => {
    const made = Object.assign(document.createElement("canvas"), { width: 32, height: 16 });
    const context = made.getContext("2d");
    context?.putImageData(new ImageData(Uint8ClampedArray.from(all.flat()), 16, 16), 0, 0);
    if (context) context.fillStyle = "#fff";
    for (let at = 0; at < 256; at += 2) context?.fillRect(16 + (at % 16) + (Math.floor(at / 16) % 2), Math.floor(at / 16), 1, 1);
    return made.toDataURL().split(",")[1] ?? "";
  }, values);
  await page.route(`**${IMAGE.url}`, (route) => route.fulfill({ body: Buffer.from(file, "base64"), contentType: "image/png" }));
  await page.evaluate((one) => globalThis.__images?.preload(one), IMAGE);
});

test("each of the 256 values of red, green and blue is multiplied by the colour, and rounded to the nearest", async ({ page }) => {
  await spawn(page, { image: IMAGE, frame: FULL, w: 96, tint: "#fffffe" });
  for (const tint of ["#fffffe", "#ff8800", "#808080", "#7f01c3", "#000001", "#33fe55"] as const) {
    await change(page, { tint });
    expect((await canvas(page)).bytes, tint).toEqual(times(values, tint));
  }
});

test("a part with clear pixels shows nothing of the full part that was there before", async ({ page }) => {
  await spawn(page, { image: IMAGE, frame: FULL, w: 96, tint: "#ff8800" });
  expect((await canvas(page)).bytes).toEqual(times(values, "#ff8800"));
  await change(page, { frame: HOLES });
  const holes = values.map((_, at) => ((at % 16) + Math.floor(at / 16)) % 2 ? [0, 0, 0, 0] : [255, 255, 255, 255]);
  expect((await canvas(page)).bytes).toEqual(times(holes, "#ff8800"));
});

test("the canvas takes a new size when its part has another one, and only then", async ({ page }) => {
  await spawn(page, { image: IMAGE, frame: FULL, w: 96, tint: "#ff8800" });
  await settle(page);
  // A canvas that takes a size, even its own, is emptied: WebKit is then slow to put pixels on it.
  const sized = await page.evaluateHandle(() => {
    const seen: number[] = [];
    const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
    Object.defineProperty(HTMLCanvasElement.prototype, "width", {
      ...real,
      set(this: HTMLCanvasElement, to: number) {
        if (this.closest("[data-gwen-slot]")) seen.push(to);
        real?.set?.call(this, to);
      },
    });
    return seen;
  });
  for (const [frame, size, count] of [
    [HOLES, [16, 16], 0],
    [FULL, [16, 16], 0],
    [[0, 0, 16, 8], [16, 8], 1],
    [[0, 8, 16, 8], [16, 8], 1],
    [[0, 0, 8, 8], [8, 8], 2],
    [FULL, [16, 16], 3],
  ] as const) {
    await change(page, { frame });
    expect((await canvas(page)).size, `${frame}`).toEqual(size);
    expect(await sized.evaluate((seen) => seen.length), `new sizes, at ${frame}`).toBe(count);
  }
});
