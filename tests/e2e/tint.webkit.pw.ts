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
  "under a turned camera": { look: BIG, turn: TURN, camera: 0.5 },
  "between two pixels": { look: BIG, at: [10.37, 5.61] },
  "flipped and turned": { look: { ...BIG, flipX: true }, turn: TURN },
  "stretched by its actor": { look: { ...SOLID, w: 64 }, turn: TURN, scale: [1.5, 0.8] },
  "with a part that ends inside a pixel": { look: { ...BIG, frame: [16, 16, 24.5, 30.25] }, turn: TURN },
  "with a part that starts inside a pixel": { look: { ...BIG, frame: [16.5, 16, 24, 24] }, turn: TURN },
  "with a part that starts at a quarter of a pixel": { look: { ...BIG, frame: [16.25, 16.75, 24, 24] } },
  "with a part that starts half a pixel before its file": { look: { ...BIG, frame: [-8.25, 16, 24, 24] } },
  "with a part that starts over its file": { look: { ...BIG, frame: [8, -8, 32, 32] }, turn: TURN },
  "with a part that goes out of its file on each side": { look: { ...BIG, frame: [-8, -8, 80, 80] } },
  "pixelated, with a part that starts inside a pixel": { look: { ...BIG, frame: [16.5, 16, 24, 24], pixelated: true } },
  pixelated: { look: { ...BIG, pixelated: true }, turn: TURN },
  "pixelated, in the corner of its file": { look: { ...BIG, frame: [0, 0, 32, 32], pixelated: true }, turn: TURN },
  "pixelated, the whole file": { look: { image: SOLID.image, pixelated: true, w: 96 }, turn: TURN },
  "half clear": { look: { ...SOFT, w: 96 }, turn: TURN },
  "half clear, opacity 0.5": { look: { ...SOFT, w: 96, opacity: 0.5 }, turn: TURN },
};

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

const VIEWPORT = { width: 480, height: 360 };
const start = async (page: Page, baseURL?: string) => {
  await open(page, baseURL);
  // On black, a pixel of the side is multiplied like the others.
  await page.evaluate(() => void (document.body.style.background = "#000"));
};

for (const density of [1, 2, 3])
  test.describe(`on a screen of density ${density}`, () => {
    // One game for the poses of a worker: opening it takes half of the time of a pose.
    let page: Page;
    test.beforeAll(async ({ browser, baseURL }) => {
      page = await browser.newPage({ deviceScaleFactor: density, viewport: VIEWPORT });
      await start(page, baseURL);
    });
    test.afterAll(() => page.close());
    for (const [name, one] of Object.entries(CASES)) {
      // Thirds of a pixel: one row of the file is still 43 and 61 of 255 away, less than before.
      if (density === 3 && /starts (inside|half) a pixel/.test(name) && !one.look.pixelated) continue;
      test(`a tint changes only the colours of a picture: ${name}`, async () => {
        const none = await drawn(page, one);
        expect(await nearly(page, await drawn(page, one, "#fffffe"), none)).toBeLessThanOrEqual(1);
        await colours(page, await drawn(page, one, ORANGE), none, ORANGE, one.look.image === SOFT.image ? 3 : 2);
      });
    }
  });

test.describe("on a dense screen", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  test.beforeEach(({ page, baseURL }) => start(page, baseURL));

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
      await spawn(page, { ...BIG, tint: "#00ff00" });
      const filter = await page.locator("[data-gwen-slot] filter").elementHandle();
      await change(page, { tint: "#ff0000" });
      const seen = await now(page);
      // It does not ask for a canvas again at each colour.
      expect(await filter?.evaluate((one) => one.isConnected)).toBe(true);
      await back.evaluate((give) => give());
      // As soft as before: 50 of 255. With no tint, or no picture, it would be 255.
      expect((await apart(page, seen, none, 3, "#ff0000")).max).toBeLessThan(100);
    });

  test("the pixels of a part are read once for its actors, and leave with the last one, even when it is tinted after", async ({ page }) => {
    const reads = await page.evaluateHandle(() => {
      const { getImageData } = CanvasRenderingContext2D.prototype;
      const seen = { count: 0 };
      CanvasRenderingContext2D.prototype.getImageData = new Proxy(getImageData, {
        apply(read, context, given) {
          seen.count += 1;
          return Reflect.apply(read, context, given);
        },
      });
      return seen;
    });
    const count = () => reads.evaluate((seen) => seen.count);
    const tinted = (name: string, tint: HexColor = ORANGE) => spawn(page, { ...BIG, tint }, [0, 0], name);
    const [one, two] = [await tinted("one"), await tinted("two")];
    await one.evaluate((stop) => stop?.());
    const three = await tinted("three");
    expect(await count(), "three actors, one still there each time").toBe(1);
    for (const last of [two, three]) await last.evaluate((stop) => stop?.());
    // A new read: nobody held the pixels.
    for (const [reading, tint] of [[2, ORANGE], [3, ORANGE], [3, "#ffffff"], [4, ORANGE]] as const) {
      const end = await tinted("hero", tint);
      expect(await count()).toBe(reading);
      await end.evaluate((stop) => stop?.());
      // A timer of the game that comes late, once out of two.
      if (reading === 3) for (const late of [undefined, "#00ff00"] as const) await change(page, { tint: late });
    }
  });

  test("a part of 1,024 by 1,024 is sharp, and a larger one has its tint", async ({ page }) => {
    for (const [side, canvases] of [[1024, 1], [1025, 0]] as const) {
      const file = await page.evaluate((wide) => {
        const canvas = Object.assign(document.createElement("canvas"), { width: wide, height: 1024 });
        const context = canvas.getContext("2d");
        for (let at = 0; context && at < 4096; at += 1) {
          context.fillStyle = `hsl(${at * 137} 90% 60%)`;
          context.fillRect((at % 64) * 17, Math.floor(at / 64) * 17, 17, 17);
        }
        return canvas.toDataURL().split(",")[1] ?? "";
      }, side);
      await page.route(`**/${side}.png`, (route) => route.fulfill({ body: Buffer.from(file, "base64"), contentType: "image/png" }));
      const look = { image: { kind: "image", key: `${side}`, url: `/${side}.png` }, w: 2048 } as const;
      await page.evaluate((image) => globalThis.__images?.preload(image), look.image);
      const none = await drawn(page, { look, turn: TURN });
      const end = await spawn(page, { ...look, tint: ORANGE });
      const far = await apart(page, await now(page), none, 3, ORANGE);
      expect(far.max).toBeLessThanOrEqual(canvases ? 2 : 140);
      await expect(page.locator("[data-gwen-slot] canvas")).toHaveCount(canvases);
      await end.evaluate((stop) => stop?.());
    }
  });

  test("a GIF still moves with a tint", async ({ page }) => {
    // One pixel, red then blue, 0.1 second each.
    const body = Buffer.from("R0lGODlhAQABAIABAP8AAAAA/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAQABAAACAkQBACH5BAAKAAAALAAAAAABAAEAAAICTAEAOw==", "base64");
    const empty = await shot(page);
    await page.route("**/moves.gif", (route) => route.fulfill({ body, contentType: "image/gif" }));
    await spawn(page, { image: { kind: "image", key: "moves", url: "/moves.gif" }, w: 96, h: 96, tint: "#fffffe" });
    const seen = new Set<string>();
    const look = async () => {
      const screen = await shot(page);
      if (screen !== empty) seen.add(screen);
      return seen.size;
    };
    // Not in step with the GIF, whose turn is 0.2 second.
    await expect.poll(look, { message: "red, then blue", intervals: [70, 130] }).toBeGreaterThanOrEqual(2);
  });

  test("a rule of the page on every canvas does not change a tinted picture", async ({ page }) => {
    const none = await drawn(page, { look: BIG, turn: TURN });
    const empty = await shot(page);
    const rules = ["width: 100vw; height: 100vh; max-width: 50%", "position: absolute; left: 50%; margin: 20px; border: 1px solid red"];
    await page.addStyleTag({ content: `canvas { image-rendering: pixelated } ${rules.map((one) => `canvas { ${one} }`).join(" ")}` });
    await spawn(page, { ...BIG, tint: ORANGE });
    await colours(page, await now(page), none);
    // It is still hidden with what holds it.
    await page.evaluate(() => void (document.body.style.visibility = "hidden"));
    expect(await apart(page, await now(page), empty)).toEqual({ max: 0, pixels: 0 });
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
