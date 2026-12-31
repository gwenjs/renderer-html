/** The pictures of the tint tests, in Chromium and in WebKit: how they are drawn, and how far two of them are. */
import { expect } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import type { HexColor, ImageLook } from "../../../src/visual.js";
import { apart, shot } from "./pixels.js";

/** 64 x 64, no two pixels alike: `solid` has no clear pixel, `soft` has a different alpha for each one. */
const ref = (key: "solid" | "soft") => ({ kind: "image", key, url: `/${key}.png` }) as const;
const PART = { frame: [16, 16, 32, 32] } as const;
export const SOLID: ImageLook = { ...PART, image: ref("solid") };
export const SOFT: ImageLook = { ...PART, image: ref("soft") };
export const TURN = Math.PI / 6;
export const BIG: ImageLook = { ...SOLID, w: 96 };
export const ORANGE = "#ff8800";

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
export const settle = (page: Page, frames = 3) =>
  page.evaluate(async (count) => {
    for (let left = count; left > 0; left -= 1) await new Promise(requestAnimationFrame);
  }, frames);

/** One actor drawn as `look`. Gives what ends it. */
export async function begin(page: Page, { look, turn = 0, scale = 1, at = [0, 0], zoom = 1, camera }: Case, tint?: HexColor) {
  await page.evaluate(([much, rotation]) => globalThis.__images?.camera(much, rotation), [zoom, camera] as const);
  return page.evaluateHandle(
    ([one, angle, size, place]) => globalThis.__images?.spawn("hero", one, place, size, angle),
    [tint === undefined ? look : { ...look, tint }, turn, scale, at] as const,
  );
}

/** The screen with one actor drawn as `look`, which then ends. */
export async function drawn(page: Page, one: Case, tint?: HexColor): Promise<string> {
  const end = await begin(page, one, tint);
  await settle(page);
  const screen = await shot(page);
  await end.evaluate((stop) => stop?.());
  await settle(page);
  return screen;
}

/**
 * For WebKit: once this ends, the next actors have the files of `look` at once. `files`: it has some, in `tint` and as it is.
 * All in the page: a slow trip to the page and back is more than the 10 frames that a file takes.
 */
export const known = (page: Page, look: ImageLook, tint: HexColor, files: boolean): Promise<void> =>
  page.evaluate(async ([one, color, some]) => {
    const next = () => new Promise(requestAnimationFrame);
    const waits = () => some && document.querySelector('[data-gwen-slot] canvas, [data-gwen-slot] > div[style*="filter("]');
    const end = globalThis.__images?.spawn("hero", { ...one, tint: color }, [0, 0]);
    for (let left = 14; left > 0 || waits(); left -= 1) await next();
    // Other colours, each for one frame: none gets a file, and the canvas stays until the part as it is has its own.
    for (let at = 0; at < 4 || (some && document.querySelector("[data-gwen-slot] canvas")); at += 1) {
      globalThis.__images?.set("hero", { tint: at % 2 ? "#123456" : "#654321" });
      await next();
    }
    end?.();
    await next();
  }, [look, tint, files] as const);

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

export const change = (page: Page, what: Partial<ImageLook>, name = "hero") =>
  page.evaluate(([who, to]) => globalThis.__images?.set(who, to), [name, what] as const);
export const spawn = (page: Page, look: ImageLook, at: readonly [number, number] = [0, 0], name = "hero", rotation = TURN) =>
  page.evaluateHandle(
    ([who, one, place, turn]) => globalThis.__images?.spawn(who, one, place, 1, turn),
    [name, look, at, rotation] as const,
  );
export const now = async (page: Page) => {
  await settle(page);
  return shot(page);
};
/** The colours are the ones of the picture with no tint, multiplied. `most`: 2 of 255, and 3 for a half clear file. */
export const colours = async (page: Page, tinted: string, none: string, tint: HexColor = ORANGE, most = 2) =>
  expect((await apart(page, tinted, none, 3, tint)).max).toBeLessThanOrEqual(most);

/** The pictures that Safari filters each time that they move. */
export const FILTERED = '[data-gwen-slot] > div[style*="filter("]';
export const filtered = (page: Page) => page.locator(FILTERED).count();
/** Waits, frame by frame, until no element is like this. */
export const without = (page: Page, selector: string) =>
  page.evaluate(async (what) => {
    while (document.querySelector(what)) await new Promise(requestAnimationFrame);
  }, selector);
/** A file of one colour, 1,200 by 1,200: whatever the way, each pixel is the tint. */
export const white = async (page: Page, key = "white") => {
  const body = Buffer.from(await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 1200 });
    const context = canvas.getContext("2d");
    if (context) context.fillStyle = "#fff";
    context?.fillRect(0, 0, 1200, 1200);
    return canvas.toDataURL().split(",")[1] ?? "";
  }), "base64");
  await page.route(`**/${key}.png`, (route) => route.fulfill({ body, contentType: "image/png" }));
  const image = { kind: "image", key, url: `/${key}.png` } as const;
  await page.evaluate((file) => globalThis.__images?.preload(file), image);
  return image;
};

/** Counts the files that the page makes and frees from now on. */
export const counted = (page: Page) =>
  page.evaluateHandle(() => {
    const { toDataURL, toBlob } = HTMLCanvasElement.prototype;
    const { revokeObjectURL } = URL;
    const count = { made: 0, freed: 0 };
    HTMLCanvasElement.prototype.toDataURL = function (...given) {
      count.made += 1;
      return toDataURL.apply(this, given);
    };
    HTMLCanvasElement.prototype.toBlob = function (...given) {
      count.made += 1;
      return toBlob.apply(this, given);
    };
    URL.revokeObjectURL = (url) => {
      count.freed += 1;
      revokeObjectURL.call(URL, url);
    };
    return count;
  });

/**
 * Follows the files that the page makes from now on. `ready` waits, 600 frames at most, until all are decoded and 30
 * frames have passed with no other: more than the 10 before a picture asks for one, or for which a new one is held, and
 * for a game that draws one frame of the screen in two. Not enough after a part that stayed for up to 60 frames: the
 * next one can wait for some 70 before it asks for its file.
 */
export const filesOf = (page: Page) =>
  page.evaluateHandle(() => {
    const { toBlob } = HTMLCanvasElement.prototype;
    const { decode } = HTMLImageElement.prototype;
    let waiting = 0;
    HTMLCanvasElement.prototype.toBlob = function (call, ...given) {
      waiting += 1;
      toBlob.call(this, (blob) => {
        call(blob);
        waiting -= 1;
      }, ...given);
    };
    HTMLImageElement.prototype.decode = async function () {
      waiting += 1;
      await decode.call(this).finally(() => (waiting -= 1));
    };
    return {
      ready: async () => {
        for (let [left, quiet] = [600, 0]; left > 0 && quiet < 30; left -= 1) {
          await new Promise(requestAnimationFrame);
          quiet = waiting === 0 ? quiet + 1 : 0;
        }
      },
    };
  });
/** From now on, no picture is decoded until `end` lets it: the last one that waits goes on, once `count` of them wait. */
export const decodings = async (page: Page) => {
  const held = await page.evaluateHandle(() => {
    const { decode } = HTMLImageElement.prototype;
    const waiting: (() => void)[] = [];
    HTMLImageElement.prototype.decode = async function () {
      await new Promise<void>((go) => waiting.push(go));
      return decode.call(this);
    };
    return waiting;
  });
  return {
    end: (count: number) =>
      held.evaluate(async (waiting, much) => {
        while (waiting.length < much) await new Promise(requestAnimationFrame);
        waiting.pop()?.();
      }, count),
  };
};
/**
 * From now on, the clock of the page only goes on by what the test passes. A crowd does not read it: it counts the
 * seconds of the game. `tint-time.webkit.pw.ts` has the tests that end one.
 */
export const clock = (page: Page) =>
  page.evaluateHandle(() => {
    let now = performance.now();
    performance.now = () => now;
    return { pass: (ms: number) => void (now += ms) };
  });
/** The time for which a crowd counts once it is over. */
export const OVER = 4000;

export const VIEWPORT = { width: 480, height: 360 };
export const start = async (page: Page, baseURL?: string) => {
  await open(page, baseURL);
  // On black, a pixel of the side is multiplied like the others.
  await page.evaluate(() => void (document.body.style.background = "#000"));
};
/**
 * For `beforeAll`: the first page of a worker, and its first tinted pictures, take some seconds on a slow machine. They
 * are not the time of the first test.
 */
export const warm = async (browser: Browser, baseURL?: string) => {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: VIEWPORT });
  try {
    await start(page, baseURL);
    await spawn(page, { image: await white(page), frame: [0, 0, 256, 256], w: 40, tint: ORANGE });
    await settle(page, 30);
  } finally {
    await page.close();
  }
};
