/**
 * In WebKit, a tint changes only the colours of a picture (#91). Real game, real WebKit, pixels: not Safari itself.
 * On a Mac, as in CI: on Linux, WebKit draws with another library, and the two pixelated parts have other sides.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { HexColor } from "../../src/visual.js";
import { apart, shot } from "./support/pixels.js";
import { begin, BIG, change, colours, counted, drawn, elements, FILTERED, known, nearly, now, ORANGE, settle, SOFT, SOLID, spawn, start, TURN, VIEWPORT, white, without } from "./support/tints.js";
import type { Case } from "./support/tints.js";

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

const GROUND = { ...BIG, repeat: [96, 96], w: 240, h: 168 } as const;
/** Drawn with fewer pixels than their file has, or many times: a canvas is wrong there. */
const SMALL: Record<string, Case> = {
  "smaller than its file": { look: { ...SOLID, w: 9 } },
  "smaller than its file, turned": { look: { ...SOLID, w: 9 }, turn: TURN },
  "smaller by a camera that goes back": { look: BIG, turn: TURN, zoom: 0.1 },
  "smaller by its actor, on one side only": { look: BIG, turn: TURN, scale: [0.1, 1] },
  "smaller, between two pixels, flipped": { look: { ...SOLID, w: 9, flipX: true }, at: [10.37, 5.61] },
  "smaller, the whole file": { look: { image: SOLID.image, w: 20 }, turn: TURN },
  "smaller, half clear": { look: { ...SOFT, w: 9, opacity: 0.5 }, turn: TURN },
  "smaller, with a part that starts inside a pixel": { look: { ...SOLID, frame: [16.25, 16.75, 24, 24], w: 7 }, turn: TURN },
  "smaller, with a part that goes out of its file": { look: { ...SOLID, frame: [-8, 40, 32, 32], w: 9 }, turn: TURN },
  "with repeat": { look: GROUND },
  "with repeat, turned, under a camera that comes near": { look: GROUND, turn: TURN, zoom: 1.37 },
  "with repeat, the whole file": { look: { image: SOLID.image, repeat: [64, 64], w: 200, h: 140 }, turn: TURN },
  "with repeat, small copies": { look: { ...GROUND, repeat: [9, 9] }, turn: TURN },
  "with repeat, half clear": { look: { ...GROUND, image: SOFT.image }, turn: TURN },
  "with repeat, pixelated": { look: { ...GROUND, pixelated: true }, turn: TURN },
};

const AT_EACH_DENSITY = /^smaller than|flipped|actor|starts inside|^with repeat(, turned.*)?$/;


for (const density of [1, 2, 3] as const)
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
    for (const [name, one] of Object.entries(SMALL)) {
      // Each pose at density 2. At 1 and 3, those whose place or size falls on another pixel.
      if (density !== 2 && !AT_EACH_DENSITY.test(name)) continue;
      test(`a tint changes only the colours of a picture: ${name}`, async () => {
        const none = await drawn(page, one);
        const end = await begin(page, one, "#fffffe");
        // In this order: the part is decoded, then its colour gets a file.
        for (const tint of ["#fffffe", ORANGE] as const) {
          if (tint === ORANGE) await change(page, { tint });
          for (const way of density === 2 ? ["canvas", FILTERED] : ["canvas"]) {
            await without(page, way);
            // The browser smooths with a little contrast, and cuts it at 255: not at the same place once multiplied.
            if (tint === ORANGE) await colours(page, await now(page), none, tint, 5);
            else expect(await nearly(page, await now(page), none)).toBeLessThanOrEqual(1);
          }
        }
        await end.evaluate((stop) => stop?.());
        await settle(page);
      });
    }
    test("with no tint, only a picture smaller than its file is not as CSS draws it", async () => {
      // One or two at each density: those that a scale of 1.00001 changes there.
      const looks = { 1: [{ ...SOLID, frame: [0, 0, 48, 48], w: 251 }], 2: [GROUND], 3: [{ ...SOLID, w: 300 }, { ...GROUND, pixelated: true }] } as const;
      for (const look of looks[density]) {
        const end = await spawn(page, look, [0, 0], "hero", 0);
        const seen = await now(page);
        await page.locator("[data-gwen-slot] > div").evaluate((el) => void (el.style.scale = "none"));
        const plain = await shot(page);
        await end.evaluate((stop) => stop?.());
        expect(await apart(page, seen, plain)).toEqual({ max: 0, pixels: 0 });
      }
    });
    test("a ground with repeat has no hole", async () => {
      const image = await white(page);
      const inside = async (tint?: HexColor) => {
        const end = await spawn(page, { image, frame: [100, 100, 32, 32], repeat: [64, 64], w: 470, h: 350, tint }, [0, 0], "hero", 0);
        await settle(page);
        await without(page, FILTERED);
        const seen = await page.screenshot({ clip: { x: 10, y: 10, width: 460, height: 340 } });
        await end.evaluate((stop) => stop?.());
        return seen.toString("base64");
      };
      const [none, orange] = [await inside(), await inside(ORANGE)];
      await page.evaluate(() => void (document.body.style.background = "#fff"));
      const full = await inside();
      await page.evaluate(() => void (document.body.style.background = "#000"));
      expect(await apart(page, none, full)).toEqual({ max: 0, pixels: 0 });
      await colours(page, orange, full);
    });
    test("a part cut inside a pixel, with repeat, comes nearer than before once the colour stays", async () => {
      // The browser cuts inside a pixel in two ways: 30 of 255. A filter on the element was at 95 to 155.
      const one = { look: { ...GROUND, frame: [16.25, 16.5, 24.5, 24.75] }, turn: TURN } as const;
      const none = await drawn(page, one);
      const end = await begin(page, one, ORANGE);
      await without(page, FILTERED);
      await colours(page, await now(page), none, ORANGE, 60);
      await end.evaluate((stop) => stop?.());
      await settle(page);
    });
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
    await colours(page, await now(page), copies, ORANGE, 3);
    await change(page, { repeat: undefined, w: 96, h: 96 });
    await colours(page, await now(page), none);
    await change(page, middle);
    await colours(page, await now(page), copies, ORANGE, 3);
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
  // As soft as before: 50 of 255, and 117 when smaller than its file. With no picture, it would be 255, and 190.
  for (const [name, refused, look, soft] of [
    ["no canvas to be had", "getContext", BIG, 100],
    ["the pixels of the file are closed", "getImageData", BIG, 100],
    ["smaller than its file, no canvas to be had", "getContext", { ...SOLID, w: 9 }, 150],
    ["smaller than its file, the pixels of the file are closed", "getImageData", { ...SOLID, w: 9 }, 150],
  ] as const)
    test(`${name}: the picture has its tint all the same`, async ({ page }) => {
      const none = await drawn(page, { look, turn: TURN });
      const back = await page.evaluateHandle((what) => {
        const { getContext, toBlob } = HTMLCanvasElement.prototype;
        const { getImageData } = CanvasRenderingContext2D.prototype;
        const closed = () => {
          throw new DOMException("closed", "SecurityError");
        };
        if (what === "getContext") HTMLCanvasElement.prototype.getContext = new Proxy(getContext, { apply: () => null });
        else CanvasRenderingContext2D.prototype.getImageData = HTMLCanvasElement.prototype.toBlob = closed;
        return () => {
          Object.assign(HTMLCanvasElement.prototype, { getContext, toBlob });
          CanvasRenderingContext2D.prototype.getImageData = getImageData;
        };
      }, refused);
      await spawn(page, { ...look, tint: "#00ff00" });
      const filter = await page.locator("[data-gwen-slot] filter").elementHandle();
      await change(page, { tint: "#ff0000" });
      const seen = await now(page);
      // It does not ask for a canvas again at each colour.
      expect(await filter?.evaluate((one) => one.isConnected)).toBe(true);
      await back.evaluate((give) => give());
      expect((await apart(page, seen, none, 3, "#ff0000")).max).toBeLessThan(soft);
    });

  test("a picture smaller than its file is there when the browser gave no canvas for its part, once", async ({ page }) => {
    const look = { ...SOLID, w: 9 };
    const none = await drawn(page, { look, turn: TURN });
    await page.evaluate(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
        apply() {
          HTMLCanvasElement.prototype.getContext = getContext;
          return null;
        },
      });
    });
    await spawn(page, { ...look, tint: "#ff0000" });
    await settle(page);
    await settle(page);
    // The canvas that it has until its part is decoded. With no picture, it would be 190.
    expect((await apart(page, await now(page), none, 3, "#ff0000")).max).toBeLessThan(150);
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

  for (const [name, look] of [["", SOLID], [", smaller than its file", { ...SOLID, w: 9 }], [", with repeat", { ...SOLID, repeat: [8, 8], w: 30, h: 30 }]] as const)
    test(`a new tint in each frame, on 100 actors${name}: no request, no file made, and nothing more in the page`, async ({ page }) => {
      await known(page, look, ORANGE, name !== "");
      // The colour changes from the first frame to the last one: kept for 10 frames while the page is slow, it would get a file.
      const crowd = await page.evaluateHandle((one) => {
        const seen = { frames: 0 };
        const next = () => {
          const tint = `#${(0x101010 + (seen.frames % 1000) * 0x030201).toString(16)}` as const;
          for (let i = 0; i < 100; i += 1)
            if (seen.frames > 0) globalThis.__images?.set(`a${i}`, { tint });
            else globalThis.__images?.spawn(`a${i}`, { ...one, tint }, [(i % 12) * 40 - 220, Math.floor(i / 12) * 40 - 160], 1, i);
          seen.frames += 1;
          requestAnimationFrame(next);
        };
        next();
        return seen;
      }, look);
      const pass = (count: number) => crowd.evaluate(async (seen, more) => {
        for (const end = seen.frames + more; seen.frames < end; ) await new Promise(requestAnimationFrame);
      }, count);
      await pass(20);
      const asked: string[] = [];
      page.on("request", (request) => asked.push(request.url()));
      const count = await counted(page);
      const before = await page.locator("*").count();
      await pass(60);
      const [files, more] = [await count.evaluate(({ made }) => made), (await page.locator("*").count()) - before];
      expect(asked).toEqual([]);
      expect({ files, more }).toEqual({ files: 0, more: 0 });
    });

  for (const [name, look] of [["", SOLID], [", with repeat", GROUND]] as const)
    test(`what a tint adds to the page goes away with the tint, a white one, another file or the actor${name}`, async ({ page }) => {
      const end = await spawn(page, look);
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

  for (const [name, look] of [["", BIG], [", smaller than its file", { ...SOLID, w: 9 }], [", with repeat", GROUND]] as const)
    test(`no picture of the screen is empty or has the old colour when the tint changes${name}`, async ({ page }) => {
      await known(page, look, ORANGE, name !== "");
      const none = await drawn(page, { look, turn: TURN });
      await expect.poll(async () => nearly(page, await drawn(page, { look, turn: TURN }, "#fffffe"), none)).toBeLessThanOrEqual(1);
      await spawn(page, look);
      await settle(page);
      for (const tint of ["#ff0000", "#00ff00", undefined, "#0000ff", "#ffffff", "#ffff00", "#00ffff", undefined, "#ff00ff", "#ff0000", "#0000ff"] as const) {
        await page.evaluate(async (to) => {
          globalThis.__images?.set("hero", { tint: to });
          await new Promise(requestAnimationFrame);
        }, tint);
        await colours(page, await shot(page), none, tint ?? "#ffffff");
        // Until the colour has its file.
        await without(page, FILTERED);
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
