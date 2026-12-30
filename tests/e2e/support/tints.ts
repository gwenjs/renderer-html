/** The pictures of the tint tests, in Chromium and in WebKit: how they are drawn, and how far two of them are. */
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { HexColor, ImageLook } from "../../../src/visual.js";
import { apart, shot } from "./pixels.js";

/** 64 x 64, no two pixels alike: `solid` has no clear pixel, `soft` has a different alpha for each one. */
const ref = (key: "solid" | "soft") => ({ kind: "image", key, url: `/${key}.png` }) as const;
const PART = { frame: [16, 16, 32, 32] } as const;
export const SOLID: ImageLook = { ...PART, image: ref("solid") };
export const SOFT: ImageLook = { ...PART, image: ref("soft") };
export const TURN = Math.PI / 6;

export interface Case {
  readonly look: ImageLook;
  readonly turn?: number;
  readonly scale?: number | [number, number];
  readonly at?: readonly [number, number];
  readonly zoom?: number;
  /** The turn of the camera, in radians. */
  readonly camera?: number;
}

/** Three pictures of the screen later, every write is painted, and so is the pose of a new actor. */
export const settle = (page: Page) =>
  page.evaluate(async () => {
    for (let left = 3; left > 0; left -= 1) await new Promise(requestAnimationFrame);
  });

/** The screen with one actor drawn as `look`, which then ends. */
export async function drawn(page: Page, { look, turn = 0, scale = 1, at = [0, 0], zoom = 1, camera }: Case, tint?: HexColor): Promise<string> {
  if (zoom !== 1 || camera !== undefined)
    await page.evaluate(([much, rotation]) => globalThis.__images?.camera(much, rotation), [zoom, camera] as const);
  const end = await page.evaluateHandle(
    ([one, angle, size, place]) => globalThis.__images?.spawn("hero", one, place, size, angle),
    [tint === undefined ? look : { ...look, tint }, turn, scale, at] as const,
  );
  await settle(page);
  const screen = await shot(page);
  await end.evaluate((stop) => stop?.());
  await settle(page);
  return screen;
}

/**
 * How far a picture tinted with `#fffffe` is from the same one with no tint, by its red and its green: that tint
 * multiplies them by one, so nothing but the filter can change them. The blue, which it changes, is for the canvas.
 */
export const nearly = async (page: Page, tinted: string, none: string) => (await apart(page, tinted, none, 2)).max;

/** The elements that draw the actors: the pictures, and what a tint adds. */
export const elements = (page: Page) => page.locator("[data-gwen-slot] *").count();

/** Opens the game of the pictures, with the two files. */
export async function open(page: Page, baseURL = ""): Promise<void> {
  await page.goto(baseURL.replace("4181", "4188"));
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs").toBe(true);
  const files = await page.evaluate(() => {
    let seed = 7;
    const next = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16) & 255;
    return [255, undefined].map((alpha) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const pixels = new ImageData(64, 64);
      pixels.data.forEach((_, at) => void (pixels.data[at] = at % 4 === 3 ? (alpha ?? next()) : next()));
      canvas.getContext("2d")?.putImageData(pixels, 0, 0);
      return canvas.toDataURL().split(",")[1] ?? "";
    });
  });
  for (const [at, { image }] of [SOLID, SOFT].entries()) {
    const body = Buffer.from(files[at] ?? "", "base64");
    await page.route(`**${image.url}`, (route) => route.fulfill({ body, contentType: "image/png" }));
    await page.evaluate((file) => globalThis.__images?.preload(file), image);
  }
}
