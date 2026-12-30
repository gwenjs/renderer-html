/**
 * In WebKit, a tint changes only the colours of a picture (#91). Real game, real WebKit, pixels: not Safari itself.
 * On a Mac, as in CI: on Linux, WebKit draws with another library, and the two pixelated parts have other sides.
 * A picture drawn with fewer pixels than its file has, and one with `repeat`, are not repaired yet.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { HexColor, ImageLook } from "../../src/visual.js";
import { apart, shot } from "./support/pixels.js";
import { drawn, elements, nearly, open, settle, SOFT, SOLID, TURN } from "./support/tints.js";
import type { Case } from "./support/tints.js";

const BIG: ImageLook = { ...SOLID, w: 96 };
const ORANGE = "#ff8800";
const CASES: Record<string, Case> = {
  "at size 1": { look: SOLID },
  enlarged: { look: BIG },
  "enlarged and turned": { look: BIG, turn: TURN },
  "under a camera that goes back": { look: BIG, zoom: 0.8 },
  "turned, under a camera that comes near": { look: BIG, turn: TURN, zoom: 1.37 },
  "small, under a large zoom": { look: { ...SOLID, w: 30 }, turn: TURN, zoom: 8 },
  "between two pixels": { look: BIG, at: [10.37, 5.61] },
  "flipped and turned": { look: { ...BIG, flipX: true }, turn: TURN },
  "stretched by its actor": { look: { ...SOLID, w: 64 }, turn: TURN, scale: [1.5, 0.8] },
  "with a part that ends inside a pixel": { look: { ...BIG, frame: [16, 16, 24.5, 30.25] }, turn: TURN },
  pixelated: { look: { ...BIG, pixelated: true }, turn: TURN },
  "pixelated, in the corner of its file": { look: { ...BIG, frame: [0, 0, 32, 32], pixelated: true }, turn: TURN },
  "pixelated, the whole file": { look: { image: SOLID.image, pixelated: true, w: 96 }, turn: TURN },
  "half clear": { look: { ...SOFT, w: 96 }, turn: TURN },
  "half clear, opacity 0.5": { look: { ...SOFT, w: 96, opacity: 0.5 }, turn: TURN },
};
const ON_SCREENS = ["enlarged", "enlarged and turned", "turned, under a camera that comes near"];

const change = (page: Page, what: Partial<ImageLook>, name = "hero") =>
  page.evaluate(([who, to]) => globalThis.__images?.set(who, to), [name, what] as const);
const spawn = (page: Page, look: ImageLook, at: readonly [number, number] = [0, 0], name = "hero") =>
  page.evaluateHandle(
    ([who, one, place, turn]) => globalThis.__images?.spawn(who, one, place, 1, turn),
    [name, look, at, TURN] as const,
  );
const now = async (page: Page) => {
  await settle(page);
  return shot(page);
};
/** The colours are the ones of the picture with no tint, multiplied. `most`: 2 of 255, and 3 for a half clear file. */
const colours = async (page: Page, tinted: string, none: string, tint: HexColor = ORANGE, most = 2) =>
  expect((await apart(page, tinted, none, 3, tint)).max).toBeLessThanOrEqual(most);

test.beforeEach(async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 480, height: 360 });
  await open(page, baseURL);
  // On black, a pixel of the side is multiplied like the others.
  await page.evaluate(() => void (document.body.style.background = "#000"));
});

for (const density of [1, 2, 3])
  test.describe(`on a screen of density ${density}`, () => {
    test.use({ deviceScaleFactor: density });
    for (const [name, one] of Object.entries(CASES))
      if (density === 2 || ON_SCREENS.includes(name))
        test(`a tint changes only the colours of a picture: ${name}`, async ({ page }) => {
          const none = await drawn(page, one);
          expect(await nearly(page, await drawn(page, one, "#fffffe"), none)).toBeLessThanOrEqual(1);
          await colours(page, await drawn(page, one, ORANGE), none, ORANGE, one.look.image === SOFT.image ? 3 : 2);
        });
  });

test.describe("on a dense screen", () => {
  test.use({ deviceScaleFactor: 2 });

  test("a tint stays right when the part, the size or the file changes, and once it is gone", async ({ page }) => {
    const other = { ...BIG, frame: [4, 8, 24, 40] } as const;
    const plain = {
      first: await drawn(page, { look: BIG, turn: TURN }),
      part: await drawn(page, { look: other, turn: TURN }),
      size: await drawn(page, { look: { ...other, w: 60 }, turn: TURN }),
      file: await drawn(page, { look: { ...other, w: 60, image: SOFT.image }, turn: TURN }),
    };
    await spawn(page, { ...BIG, tint: ORANGE });
    await colours(page, await now(page), plain.first);
    await change(page, { frame: other.frame });
    await colours(page, await now(page), plain.part);
    await change(page, { w: 60 });
    await colours(page, await now(page), plain.size);
    await change(page, { image: SOFT.image });
    await colours(page, await now(page), plain.file, ORANGE, 3);
    await change(page, { tint: "#00ff88" });
    await colours(page, await now(page), plain.file, "#00ff88", 3);
    await change(page, { tint: undefined });
    expect(await apart(page, await now(page), plain.file)).toEqual({ max: 0, pixels: 0 });
  });

  test("actors that show the same part keep a tint each, and one that ends takes nothing from the others", async ({ page }) => {
    const none = await drawn(page, { look: BIG, turn: TURN });
    const last = await spawn(page, { ...BIG, tint: "#00f" }, [150, 0], "last");
    await spawn(page, { ...BIG, tint: "#0f0" }, [-150, 0], "first");
    await spawn(page, { ...BIG, tint: ORANGE });
    await change(page, { visible: false }, "first");
    await last.evaluate((stop) => stop?.());
    await colours(page, await now(page), none);
    await change(page, { tint: "#0088ff" });
    await colours(page, await now(page), none, "#0088ff");
  });

  test("a picture with repeat has its tint, and one that takes repeat, then leaves it, too", async ({ page }) => {
    const middle = { frame: [16, 16, 32, 32], repeat: [48, 48], w: 120, h: 72 } as const;
    const none = await drawn(page, { look: { ...BIG, h: 96 }, turn: TURN });
    const copies = await drawn(page, { look: { ...BIG, ...middle }, turn: TURN });
    await spawn(page, { ...BIG, ...middle, tint: ORANGE });
    const always = await now(page);
    // Not repaired yet, as soft as before: 99 of 255. With no tint, or no picture, it would be 255.
    expect((await apart(page, always, copies, 3, ORANGE)).max).toBeLessThan(140);
    await change(page, { repeat: undefined, w: 96, h: 96 });
    await colours(page, await now(page), none);
    await change(page, middle);
    expect(await apart(page, await now(page), always)).toEqual({ max: 0, pixels: 0 });
  });

  test("a file of another origin has its tint", async ({ page }) => {
    const none = await drawn(page, { look: BIG, turn: TURN });
    const body = await page.evaluate(async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())], SOLID.image.url);
    const headers = { "Access-Control-Allow-Origin": "*" };
    await page.route("http://files.test/far.png", (route) => route.fulfill({ body: Buffer.from(body), contentType: "image/png", headers }));
    await spawn(page, { ...BIG, image: { kind: "image", key: "far", url: "http://files.test/far.png" }, tint: ORANGE });
    await expect.poll(async () => (await apart(page, await shot(page), none, 3, ORANGE)).max).toBeLessThanOrEqual(2);
  });

  // An old iPhone gives no context when the canvases of the page take too much memory.
  for (const [name, refused] of [["no canvas to be had", "getContext"], ["the pixels of the file are closed", "getImageData"]] as const)
    test(`${name}: the picture has its tint all the same`, async ({ page }) => {
      const none = await drawn(page, { look: BIG, turn: TURN });
      const back = await page.evaluateHandle((what) => {
        const { getContext } = HTMLCanvasElement.prototype;
        const { getImageData } = CanvasRenderingContext2D.prototype;
        const closed = () => {
          throw new DOMException("closed", "SecurityError");
        };
        if (what === "getContext") HTMLCanvasElement.prototype.getContext = new Proxy(getContext, { apply: () => null });
        else CanvasRenderingContext2D.prototype.getImageData = closed;
        return () => {
          HTMLCanvasElement.prototype.getContext = getContext;
          CanvasRenderingContext2D.prototype.getImageData = getImageData;
        };
      }, refused);
      await spawn(page, { ...BIG, tint: "#ff0000" });
      const seen = await now(page);
      await back.evaluate((give) => give());
      // As soft as before: 50 of 255. With no tint, or no picture, it would be 255.
      expect((await apart(page, seen, none, 3, "#ff0000")).max).toBeLessThan(100);
    });

  test("a new tint in each frame, on 100 actors: no request, no file made, and nothing more in the page", async ({ page }) => {
    const asked: string[] = [];
    await page.evaluate((look) => {
      const { toDataURL } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.toDataURL = function (...given) {
        document.body.append(document.createElement("made-file"));
        return toDataURL.apply(this, given);
      };
      for (let i = 0; i < 100; i += 1)
        globalThis.__images?.spawn(`a${i}`, { ...look, tint: "#123456" }, [(i % 12) * 40 - 220, Math.floor(i / 12) * 40 - 160], 1, i);
    }, SOLID);
    await settle(page);
    const before = await page.locator("*").count();
    page.on("request", (request) => asked.push(request.url()));
    await page.evaluate(async () => {
      for (let frame = 0; frame < 60; frame += 1) {
        const tint = `#${(0x101010 + frame * 0x030201).toString(16)}` as const;
        for (let i = 0; i < 100; i += 1) globalThis.__images?.set(`a${i}`, { tint });
        await new Promise(requestAnimationFrame);
      }
    });
    expect(asked).toEqual([]);
    await expect(page.locator("made-file")).toHaveCount(0);
    expect(await page.locator("*").count()).toBe(before);
  });

  test("what a tint adds to the page goes away with the tint, a white one, another file or the actor", async ({ page }) => {
    const end = await spawn(page, SOLID);
    await settle(page);
    await page.route("**/never.png", () => undefined);
    for (const gone of [{ tint: undefined }, { tint: "#FFF" }, { image: { kind: "image", key: "never", url: "/never.png" } }] as const) {
      await change(page, { image: SOLID.image, tint: ORANGE });
      expect(await elements(page)).toBeGreaterThan(1);
      await change(page, gone);
      expect(await elements(page)).toBe(1);
    }
    await change(page, { image: SOLID.image, tint: ORANGE });
    await end.evaluate((stop) => stop?.());
    await settle(page);
    expect(await elements(page)).toBe(0);
  });

  test("no picture of the screen is empty or has the old colour when the tint changes", async ({ page }) => {
    const none = await drawn(page, { look: BIG, turn: TURN });
    await spawn(page, BIG);
    await settle(page);
    for (const tint of ["#ff0000", "#00ff00", undefined, "#0000ff", "#ffffff", "#ffff00", "#00ffff", undefined, "#ff00ff"] as const) {
      await page.evaluate(async (to) => {
        globalThis.__images?.set("hero", { tint: to });
        await new Promise(requestAnimationFrame);
      }, tint);
      await colours(page, await shot(page), none, tint ?? "#ffffff");
    }
  });

  test("a tinted picture stays until the first picture of the next scene", async ({ page }) => {
    await page.evaluate(() => globalThis.__images?.preload({ kind: "image", key: "next", url: "/next.png" }));
    await spawn(page, { ...BIG, tint: ORANGE });
    await settle(page);
    // What the browser can paint until the slot goes: the alpha of its middle, read in each task, 0 when it is empty.
    const seen = await page.evaluate(async () => {
      const alphas: number[] = [];
      const slot = document.querySelector("[data-gwen-slot]");
      await new Promise(requestAnimationFrame);
      let there = false;
      const going = globalThis.__images?.go("ready").then(() => void (there = true));
      const { port1, port2 } = new MessageChannel();
      while (slot?.isConnected) {
        const context = slot.querySelector("canvas")?.getContext("2d");
        alphas.push(context && context.canvas.width > 0 ? (context.getImageData(16, 16, 1, 1).data[3] ?? 0) : 0);
        await new Promise((next) => {
          port1.onmessage = next;
          port2.postMessage(0);
        });
      }
      await going;
      return there ? alphas : [];
    });
    expect(new Set(seen)).toEqual(new Set([255]));
  });
});
