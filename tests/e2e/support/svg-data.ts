/** An SVG in a `data:` url: CSS paints a short address, one for all the actors, and never its text. In each browser. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "../../../src/visual.js";
import { VIEWPORT } from "./pixels.js";

const GAME = "http://127.0.0.1:4188/";
const ref = (url: string) => ({ kind: "image", key: "art", url }) as const;
const RECTS = ["red", "lime", "blue", "yellow"]
  .map((fill, at) => `<rect x="${(at % 2) * 16}" y="${at > 1 ? 16 : 0}" width="16" height="16" fill="${fill}"/>`)
  .join("");
/** Red, lime, blue and yellow, 16 by 16 each. */
const svg = (more = ""): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${RECTS}${more}</svg>`;
const dataOf = (text: string): string => `data:image/svg+xml,${encodeURIComponent(text)}`;
/** 2,000 more letters: no style can hold them unseen. */
const ART = ref(dataOf(svg(`<desc>${"x".repeat(2000)}</desc>`)));

/** What the page shows: four colours in a grid of 4 by 4, small letters when a tint makes them darker. */
const WHOLE = "32x32 RRLL RRLL BBYY BBYY";
const DARK = WHOLE.replace(/[RLBY]/g, (letter) => letter.toLowerCase());
const COPIES = "64x64 RLRL BYBY RLRL BYBY";
const GREY = "#888888";

/** The box of what is painted on the white page, in CSS pixels, then its colours in a grid of 4 by 4. */
export async function seen(page: Page): Promise<string> {
  const picture = (await page.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) throw new Error("no 2d context");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    const at = (x: number, y: number) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
    let [x0, y0, x1, y1] = [width, height, 0, 0];
    // No array for a pixel: a dense screen has millions of them, and a slow machine took a second for each screen.
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const first = (y * width + x) * 4;
        if (Math.min(pixels[first] ?? 255, pixels[first + 1] ?? 255, pixels[first + 2] ?? 255) < 127)
          [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
      }
    if (x1 === 0) return "nothing";
    const names: Record<string, string> = { "100": "r", "010": "l", "001": "b", "110": "y" };
    const letter = (column: number, row: number): string => {
      const color = at(Math.floor(x0 + ((column + 0.5) * (x1 - x0)) / 4), Math.floor(y0 + ((row + 0.5) * (y1 - y0)) / 4));
      const name = names[color.map((part) => (part > 60 ? 1 : 0)).join("")] ?? "?";
      return Math.max(...color) > 200 ? name.toUpperCase() : name;
    };
    const side = [0, 1, 2, 3];
    const box = [x1 - x0, y1 - y0].map((length) => length / devicePixelRatio).join("x");
    return `${box} ${side.map((row) => side.map((column) => letter(column, row)).join("")).join(" ")}`;
  }, picture);
}

interface Count {
  /** The addresses that the page made, and the ones it freed, each time. */
  readonly made: string[];
  readonly freed: string[];
  /** The addresses that the policy of the page refused. */
  readonly refused: string[];
  /** Runs when an address has just been made. */
  onMade?: () => unknown;
}
declare global {
  var __count: Count;
}

/** The game, with a count of the addresses. `policy`: the one of the page. */
async function open(page: Page, policy?: string): Promise<void> {
  await page.setViewportSize(VIEWPORT);
  await page.addInitScript(() => {
    const count: Count = { made: [], freed: [], refused: [] };
    globalThis.__count = count;
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = (file) => {
      const url = createObjectURL.call(URL, file);
      count.made.push(url);
      count.onMade?.();
      return url;
    };
    URL.revokeObjectURL = (url) => {
      count.freed.push(url);
      revokeObjectURL.call(URL, url);
    };
    document.addEventListener("securitypolicyviolation", ({ blockedURI }) => void count.refused.push(blockedURI));
  });
  if (policy !== undefined)
    await page.route(GAME, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": policy } });
    });
  await page.goto(GAME);
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs").toBe(true);
}
const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const load = (page: Page, image = ART) => page.evaluate((file) => globalThis.__images?.preload(file), image);
const spawn = (page: Page, name: string, look: Partial<ImageLook> = {}, at: readonly [number, number] = [0, 0]) =>
  page.evaluateHandle(([who, one, place]) => globalThis.__images?.spawn(who, one, place), [name, { image: ART, ...look }, at] as const);
/** Changes an actor, then what the page shows. */
async function set(page: Page, name: string, change: Partial<ImageLook>): Promise<string> {
  await page.evaluate(([who, what]) => globalThis.__images?.set(who, what), [name, change] as const);
  await settle(page);
  return seen(page);
}
const count = (page: Page) =>
  page.evaluate(() => ({ made: globalThis.__count.made.length, freed: globalThis.__count.freed.length }));
/** Every address that was made is freed, and once. */
const left = (page: Page) =>
  page.evaluate(() => {
    const { made, freed } = globalThis.__count;
    return { kept: made.filter((url) => !freed.includes(url)).length, twice: freed.length - new Set(freed).size };
  });
const styles = (page: Page) =>
  page.locator("[data-gwen-slot] *").evaluateAll((all) => all.map((el) => el.getAttribute("style") ?? ""));
const stop = (page: Page) => page.evaluate(async () => void (await globalThis.__images?.stop()));

/** The tests, for the file of each browser. */
export function svgDataTests(): void {
  test("ten actors share one address, and no element has the text of the file, after a set too", async ({ page }) => {
    await open(page);
    await load(page);
    for (let at = 0; at < 10; at += 1) await spawn(page, `hero${at}`, at % 2 ? { tint: GREY } : {}, [at * 40 - 200, 0]);
    await page.evaluate(() => globalThis.__images?.set("hero0", { flipX: true, tint: "#ff0000" }));
    await settle(page);
    const files = (await styles(page)).flatMap((style) => /(?:blob|data):[^"]*/.exec(style)?.[0] ?? []);
    expect(files.map((file) => file.slice(0, 5))).toEqual(Array.from(files, () => "blob:"));
    expect([files.length, new Set(files).size]).toEqual([10, 1]);
    expect(await count(page)).toEqual({ made: 1, freed: 0 });
  });

  test("each look is drawn right, and the pixels of a part are read, with a foreignObject in the file", async ({ page }) => {
    await open(page);
    const html = '<foreignObject width="2" height="2"><p xmlns="http://www.w3.org/1999/xhtml">a</p></foreignObject>';
    const image = ref(dataOf(svg(html)));
    await load(page, image);
    const part = { frame: [8, 8, 16, 16], w: 64, h: 64, repeat: [32, 32] } as const;
    const looks: Record<string, [look: Partial<ImageLook>, shown: string]> = {
      plain: [{}, WHOLE],
      stretched: [{ w: 80, h: 40 }, WHOLE.replace("32x32", "80x40")],
      tint: [{ tint: GREY }, DARK],
      frame: [{ frame: [8, 8, 16, 16] }, WHOLE.replace("32x32", "16x16")],
      repeat: [{ w: 64, h: 64, repeat: [32, 32] }, COPIES],
      "frame and repeat": [part, COPIES],
      "frame, repeat and tint": [{ ...part, tint: GREY }, `64x64 ${COPIES.slice(6).toLowerCase()}`],
    };
    const shown: Record<string, string> = {};
    for (const [name, [look]] of Object.entries(looks)) {
      const end = await spawn(page, name, { ...look, image });
      await settle(page);
      shown[name] = await seen(page);
      await end.evaluate((ends) => ends?.());
      await settle(page);
    }
    expect(shown).toEqual(Object.fromEntries(Object.entries(looks).map(([name, [, wanted]]) => [name, wanted])));
    expect(await page.evaluate(() => globalThis.__images?.errors)).toEqual([]);
  });

  test("each way to write the url gives one address: base64, a percent sign alone, another encoding, a fragment", async ({ page, browserName }) => {
    await open(page);
    // Read with another encoding, the black part is not hidden.
    const letter = '<rect class="é" width="32" height="32"/><style>.\\e9 {display:none}</style>';
    const text = svg(`${letter}<desc>100%</desc><view id="red" viewBox="0 0 16 16"/>`);
    const raw = text.replaceAll('"', "'").replaceAll("#", "%23");
    const RED = "32x32 RRRR RRRR RRRR RRRR";
    const urls: [url: string, shown: string][] = [
      [`data:image/svg+xml;base64,${Buffer.from(text).toString("base64")}`, WHOLE],
      [`data:image/svg+xml;charset=utf-8,${raw}`, WHOLE],
      [`data:image/svg+xml;utf8,${raw}`, WHOLE],
      [`${dataOf(text)}#red`, RED],
    ];
    const latin1 = encodeURIComponent(`<?xml version="1.0" encoding="ISO-8859-1"?>${text}`).replace("%C3%A9", "%E9");
    const other = `data:image/svg+xml,${latin1}`;
    // Chromium refuses each SVG that is not in UTF-8, in a plain `<img>` too.
    if (browserName === "chromium") await expect(load(page, ref(other))).rejects.toThrow("RENDERER:IMAGE_LOAD_FAILED");
    else urls.push([other, WHOLE]);
    for (const [at, [url, shown]] of urls.entries()) {
      await load(page, ref(url));
      const end = await spawn(page, "hero", { image: ref(url) });
      await settle(page);
      expect([await seen(page), await count(page)], url.slice(0, 40)).toEqual([shown, { made: at + 1, freed: 0 }]);
      await end.evaluate((ends) => ends?.());
      await settle(page);
    }
  });

  test("a PNG in a data: url and the files with an address keep it: none is made", async ({ page }) => {
    await open(page);
    await page.route("**/art.svg", (route) => route.fulfill({ body: svg(), contentType: "image/svg+xml" }));
    const png = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 32, height: 32 });
      canvas.getContext("2d")?.fillRect(0, 0, 32, 32);
      return canvas.toDataURL();
    });
    for (const url of [png, "/art.svg", "/sheet.png"]) {
      await load(page, ref(url));
      const end = await spawn(page, "hero", { image: ref(url) });
      await settle(page);
      const [style = ""] = await styles(page);
      expect(style.includes(`url("${url}")`), url.slice(0, 40)).toBe(true);
      await end.evaluate((ends) => ends?.());
      await settle(page);
    }
    expect(await count(page)).toEqual({ made: 0, freed: 0 });
  });

  test("once preloaded, the file is on the first picture", async ({ page }) => {
    await open(page);
    // At the very end of the preload: a new element has the address at once.
    const first = await page.evaluate(async (image) => {
      await globalThis.__images?.preload(image);
      globalThis.__images?.spawn("hero", { image }, [0, 0]);
      return document.querySelector<HTMLElement>("[data-gwen-slot] > div")?.style.backgroundImage.slice(0, 10);
    }, ART);
    await settle(page);
    expect([first, await seen(page), await count(page)]).toEqual([`url("blob:`, WHOLE, { made: 1, freed: 0 }]);
  });

  test("a page whose policy refuses blob: shows the file, with one refusal at the load and no error", async ({ page }) => {
    await open(page, "img-src 'self' data:");
    await load(page);
    const end = await spawn(page, "other");
    await spawn(page, "hero");
    await end.evaluate((ends) => ends?.());
    expect(await set(page, "hero", { tint: GREY })).toBe(DARK);
    expect(await set(page, "hero", { tint: undefined })).toBe(WHOLE);
    const told = await page.evaluate(() => [globalThis.__count.refused.length, globalThis.__images?.errors]);
    expect([told, await left(page)]).toEqual([[1, []], { kept: 0, twice: 0 }]);
  });

  test("a file that is forgotten while an actor draws it is still there for the next set, and all is freed at the stop", async ({ page }) => {
    await open(page);
    await load(page);
    const end = await spawn(page, "other");
    await spawn(page, "hero");
    await page.evaluate((image) => globalThis.__images?.forget(image), ART);
    await end.evaluate((ends) => ends?.());
    await page.requestGC();
    expect(await set(page, "hero", { tint: GREY })).toBe(DARK);
    expect(await count(page)).toEqual({ made: 1, freed: 0 });
    await load(page);
    expect(await count(page)).toEqual({ made: 2, freed: 0 });
    await stop(page);
    expect([await count(page), await left(page)]).toEqual([{ made: 2, freed: 2 }, { kept: 0, twice: 0 }]);
  });

  test("a file that nothing holds any more is freed before the stop, and not again by it", async ({ page }) => {
    await open(page);
    await load(page);
    await page.evaluate((image) => globalThis.__images?.forget(image), ART);
    await expect
      .poll(async () => {
        await page.requestGC();
        return count(page);
      })
      .toEqual({ made: 1, freed: 1 });
    await stop(page);
    expect(await count(page)).toEqual({ made: 1, freed: 1 });
  });

  for (const [when, made] of [["before its address is made", 0], ["while its address is decoded", 1]] as const)
    test(`an engine that stops ${when} keeps no address`, async ({ page }) => {
      await open(page);
      await page.evaluate(
        async ([image, early]) => {
          const stopped = new Promise<void>((done) => {
            const end = async () => {
              await globalThis.__images?.stop();
              done();
            };
            globalThis.__count.onMade = () => void queueMicrotask(end);
            if (early) queueMicrotask(end);
          });
          // The file is there only once the engine has stopped.
          const { decode } = HTMLImageElement.prototype;
          if (early)
            HTMLImageElement.prototype.decode = async function () {
              await stopped;
              return decode.call(this);
            };
          await globalThis.__images?.preload(image).catch(() => undefined);
          // And what comes after the stop, or no stop at all when no address is made.
          const wait = () => new Promise((done) => setTimeout(done, 300));
          await Promise.race([stopped, wait()]);
          await wait();
        },
        [ART, made === 0] as const,
      );
      expect([await count(page), await left(page)]).toEqual([{ made, freed: made }, { kept: 0, twice: 0 }]);
    });

  test("two engines have one address each: one that stops takes nothing from the other", async ({ page }) => {
    await open(page);
    await load(page);
    await spawn(page, "hero");
    await page.evaluate(async (image) => {
      const other = await globalThis.__images?.engine();
      await other?.preload(image);
      await other?.stop();
    }, ART);
    expect(await count(page)).toEqual({ made: 2, freed: 1 });
    expect(await set(page, "hero", { tint: GREY })).toBe(DARK);
    await stop(page);
    expect([await count(page), await left(page)]).toEqual([{ made: 2, freed: 2 }, { kept: 0, twice: 0 }]);
  });
}
