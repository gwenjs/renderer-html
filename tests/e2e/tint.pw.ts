/** A tint multiplies the colours of a picture and changes nothing else (#88). Real game, real Chromium, pixels. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { HexColor, ImageLook } from "../../src/visual.js";
import { apart, colorsAt, film, painted, shot, VIEWPORT } from "./support/pixels.js";
import { begin, drawn, elements, nearly, open, settle, SOFT, SOLID, TURN } from "./support/tints.js";
import type { Case } from "./support/tints.js";

const SIZES: Record<string, Case> = {
  "at size 1": { look: SOLID },
  enlarged: { look: { ...SOLID, w: 96 } },
  turned: { look: SOLID, turn: TURN },
  "enlarged and turned": { look: { ...SOLID, w: 96 }, turn: TURN },
};
const LONG: ImageLook = { ...SOLID, w: 600, h: 24 };
const TURNED: Record<string, Case> = {
  ...SIZES,
  "reduced and turned": { look: { ...SOLID, w: 20 }, turn: TURN },
  "flipX and turned": { look: { ...SOLID, w: 96, flipX: true }, turn: TURN },
  "flipY and turned": { look: { ...SOLID, w: 96, flipY: true }, turn: TURN },
  "on an actor with a negative scale": { look: { ...SOLID, w: 96 }, turn: TURN, scale: [-1, 1] },
  "stretched by its actor": { look: { ...SOLID, w: 48 }, turn: TURN, scale: [2, 0.5] },
  repeated: { look: { ...SOLID, repeat: [48, 48], w: 120, h: 72 }, turn: TURN },
  "long and turned": { look: LONG, turn: TURN },
  "five degrees from a quarter turn": { look: SOLID, turn: (85 * Math.PI) / 180 },
  "upright, on an actor with a scale": { look: SOLID, scale: 0.7, at: [10, -20] },
  "upright, pixelated, on an actor with a scale": { look: { ...SOLID, pixelated: true }, scale: 0.7, at: [10, -20] },
  "upright, under a camera with a zoom": { look: { ...SOLID, w: 96 }, zoom: 0.8 },
  "upright, pixelated, under a camera with a zoom": { look: { ...SOLID, w: 48, pixelated: true }, zoom: 0.6 },
  "under a camera that turns": { look: { ...SOLID, w: 96 }, camera: TURN },
  "turned, under a camera that turns and zooms": { look: { ...SOLID, w: 48 }, turn: TURN, camera: -0.9, zoom: 1.5 },
  "upright on the screen, turned as its camera": { look: { ...SOLID, w: 96 }, turn: 0.5, camera: 0.5 },
};
/** Against the canvas only: a half clear pixel rounds once more. */
const CLEAR: Record<string, Case> = {
  "half clear": { look: { ...SOFT, w: 96 }, turn: TURN },
  "half clear, opacity 0.5": { look: { ...SOFT, w: 96, opacity: 0.5 }, turn: TURN },
};

/** The same picture on a plain canvas, tinted before it is drawn, as `@gwenjs/renderer-canvas` does. */
async function onCanvas(page: Page, { look, turn = 0, camera = 0 }: Case, tint: HexColor = "#ffffff"): Promise<string> {
  await page.evaluate(
    async ({ url, size, angle, opacity, tint: color, screen }) => {
      const file = new Image();
      file.src = url;
      await file.decode();
      const [part, plain] = [document.createElement("canvas"), document.createElement("canvas")];
      part.width = part.height = 32;
      const small = part.getContext("2d", { willReadFrequently: true });
      small?.drawImage(file, -16, -16);
      const pixels = small?.getImageData(0, 0, 32, 32);
      if (small && pixels) {
        const by = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);
        pixels.data.forEach((value, at) => void (pixels.data[at] = value * (by[at % 4] ?? 1)));
        small.putImageData(pixels, 0, 0);
      }
      Object.assign(plain, { id: "plain", width: screen.width, height: screen.height });
      plain.style.cssText = "position:fixed;inset:0;z-index:99";
      const context = plain.getContext("2d", { willReadFrequently: true });
      if (context === null) return;
      context.globalAlpha = opacity;
      context.translate(screen.width / 2, screen.height / 2);
      context.rotate(angle);
      context.drawImage(part, -size / 2, -size / 2, size, size);
      document.body.append(plain);
    },
    { url: look.image.url, size: look.w ?? 32, angle: turn - camera, opacity: look.opacity ?? 1, tint, screen: page.viewportSize() ?? VIEWPORT },
  );
  await settle(page);
  const screen = await shot(page);
  await page.evaluate(() => document.getElementById("plain")?.remove());
  return screen;
}

test.beforeEach(async ({ page, baseURL }) => {
  await page.setViewportSize(VIEWPORT);
  await open(page, baseURL);
});

for (const [name, one] of Object.entries(SIZES))
  test(`a white tint changes no pixel of a picture ${name}`, async ({ page }) => {
    const plain = await drawn(page, one);
    expect(await apart(page, await drawn(page, one, "#fff"), plain)).toEqual({ max: 0, pixels: 0 });
    expect(await apart(page, await drawn(page, one, "#ffffff"), plain)).toEqual({ max: 0, pixels: 0 });
  });

for (const [name, one] of Object.entries(TURNED))
  test(`a tint that is nearly white changes a picture by 1 of 255 at most: ${name}`, async ({ page }) => {
    const [none, tinted] = [await drawn(page, one), await drawn(page, one, "#fffffe")];
    expect(await nearly(page, tinted, none)).toBeLessThanOrEqual(1);
  });

const AGAINST = ["turned", "enlarged and turned", "reduced and turned", "under a camera that turns"].map((name) => [name, TURNED[name]] as const);
for (const [name, one] of [...AGAINST, ...Object.entries(CLEAR)])
  test(`a tinted picture is at most 1 of 255 further from the canvas than with no tint: ${name}`, async ({ page }) => {
    if (one === undefined) throw new Error("no such case");
    const none = await apart(page, await drawn(page, one), await onCanvas(page, one));
    const tinted = await apart(page, await drawn(page, one, "#ff8800"), await onCanvas(page, one, "#ff8800"));
    expect(tinted.max).toBeLessThanOrEqual(none.max + 1);
  });

test("a tinted picture on a quarter turn is at most 1 of 255 further from the canvas than with no tint", async ({ page }) => {
  // At the size of the other tests, a picture with no tint is itself 16 from the canvas on some machines.
  await page.setViewportSize({ width: 800, height: 600 });
  await settle(page);
  const one = { look: SOLID, turn: Math.PI / 2 };
  const none = await apart(page, await drawn(page, one), await onCanvas(page, one));
  const tinted = await apart(page, await drawn(page, one, "#ff8800"), await onCanvas(page, one, "#ff8800"));
  expect(tinted.max).toBeLessThanOrEqual(none.max + 1);
});

test("nothing is cut: a long picture at 45 degrees is whole with a tint", async ({ page }) => {
  const extent = async (tint?: HexColor) => {
    const end = await page.evaluateHandle(
      (look) => globalThis.__images?.spawn("hero", look, [0, 0], 1, Math.PI / 4),
      tint === undefined ? LONG : { ...LONG, tint },
    );
    await settle(page);
    const [found] = await painted(page, [[0, 0]], 700);
    await end.evaluate((stop) => stop?.());
    return found?.box;
  };
  const whole = await extent();
  // (600 + 24) / sqrt(2) = 441.2, and the sides are smooth.
  expect(whole).toMatch(/^44[1-3]x44[1-3]@/);
  expect(await extent("#ff8800")).toBe(whole);
});

test("nothing is cut: a large ground of small copies is whole with a tint", async ({ page }) => {
  // 1,600 copies of a file of 64 pixels: 102,400 pixels of the file, the last ones on the right of the screen.
  const one = { look: { image: SOLID.image, repeat: [1, 1], w: 1600, h: 40, anchor: [1, 0.5] }, at: [600, 0] } as const;
  expect(await nearly(page, await drawn(page, one, "#fffffe"), await drawn(page, one))).toBeLessThanOrEqual(1);
});

test("in WebKit, the slot keeps the turn, and the picture is painted in a canvas", async ({ page, baseURL }) => {
  // Its pixels are read in `tint.webkit.pw.ts`. Here, Chromium takes its way, which it chooses by the vendor.
  await page.addInitScript(() => Object.defineProperty(navigator, "vendor", { value: "Apple Computer, Inc." }));
  await page.goto(baseURL?.replace("4181", "4188") ?? "");
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined)).toBe(true);
  await page.evaluate(async (look) => {
    await globalThis.__images?.preload(look.image);
    globalThis.__images?.spawn("hero", { ...look, tint: "#ff8800" }, [0, 0], 1, 0.5);
  }, SOLID);
  await settle(page);
  await expect(page.locator("[data-gwen-slot]")).toHaveAttribute("style", /rotate\(0\.5rad\)/);
  await expect(page.locator("[data-gwen-slot] canvas")).toHaveCount(1);
});

test("a tint changes no pixel more while the camera turns, and once it is straight again", async ({ page }) => {
  const one = { look: { ...SOLID, w: 96 }, at: [10, -20], scale: 0.7 } as const;
  const upright = await drawn(page, one, "#fffffe");
  const wanted = [await drawn(page, { ...one, camera: 0.5 }, "#fffffe"), await drawn(page, { ...one, camera: 1.2 }, "#fffffe")];
  await begin(page, one, "#fffffe");
  const now = async (angle: number) => {
    await page.evaluate((to) => globalThis.__images?.camera(1, to), angle);
    await settle(page, 6);
    return shot(page);
  };
  expect(await apart(page, await now(0.5), wanted[0] ?? "")).toEqual({ max: 0, pixels: 0 });
  expect(await apart(page, await now(1.2), wanted[1] ?? "")).toEqual({ max: 0, pixels: 0 });
  expect(await apart(page, await now(0), upright)).toEqual({ max: 0, pixels: 0 });
  // Once the tint is gone, the camera turns the slot alone.
  const plain = await drawn(page, { ...one, camera: 0.5 });
  await begin(page, one, "#fffffe");
  await settle(page, 6);
  await page.evaluate(() => globalThis.__images?.set("hero", { tint: "#fff" }));
  await settle(page, 6);
  expect(await apart(page, await now(0.5), plain)).toEqual({ max: 0, pixels: 0 });
});

test("a tint set on a turned actor changes no pixel more, then as it turns, and once it is gone", async ({ page }) => {
  const [look, at, scale] = [SOLID, [10, -20], 3] as const;
  const [first, second] = [await drawn(page, { look, at, scale, turn: TURN }), await drawn(page, { look, at, scale, turn: 1.2 })];
  const upright = await drawn(page, { look, at, scale }, "#fffffe");
  const now = async (change: { tint?: HexColor; turn?: number }) => {
    await page.evaluate(({ tint, turn }) => {
      if (tint !== undefined) globalThis.__images?.set("hero", { tint });
      if (turn !== undefined) globalThis.__images?.turn("hero", turn);
    }, change);
    await settle(page);
    return shot(page);
  };
  await page.evaluate(([one, ...pose]) => globalThis.__images?.spawn("hero", one, ...pose), [look, at, scale, TURN] as const);
  await settle(page);
  expect(await nearly(page, await now({ tint: "#fffffe" }), first)).toBeLessThanOrEqual(1);
  expect(await apart(page, await now({ turn: 0 }), upright)).toEqual({ max: 0, pixels: 0 });
  expect(await nearly(page, await now({ turn: 1.2 }), second)).toBeLessThanOrEqual(1);
  expect(await apart(page, await now({ tint: "#fff" }), second)).toEqual({ max: 0, pixels: 0 });
  expect(await apart(page, await now({ turn: TURN }), first)).toEqual({ max: 0, pixels: 0 });
});

test("a file that comes after the actor is drawn as sharp, with its tint", async ({ page }) => {
  const look = { ...SOLID, w: 96 };
  const empty = await shot(page);
  const none = await drawn(page, { look, turn: TURN });
  const body = await page.evaluate(async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())], SOLID.image.url);
  let send = (): void => {};
  const placed = new Promise<void>((done) => void (send = done));
  await page.route("**/late.png", async (route) => {
    await placed;
    await route.fulfill({ body: Buffer.from(body), contentType: "image/png" });
  });
  const late = { ...look, image: { kind: "image", key: "late", url: "/late.png" }, tint: "#fffffe" } as const;
  await page.evaluate(([one, turn]) => globalThis.__images?.spawn("hero", one, [0, 0], 1, turn), [late, TURN] as const);
  await settle(page);
  expect(await apart(page, await shot(page), empty), "the actor has its place, and no picture yet").toEqual({ max: 0, pixels: 0 });
  send();
  await expect.poll(async () => nearly(page, await shot(page), none)).toBeLessThanOrEqual(1);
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
      globalThis.__images?.spawn(`a${i}`, { ...look, tint: "#123456" }, [(i % 12) * 60 - 330, Math.floor(i / 12) * 60 - 240], 1, i);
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
  const end = await page.evaluateHandle((look) => globalThis.__images?.spawn("hero", look, [0, 0], 1, 0.5), SOLID);
  await settle(page);
  expect(await elements(page)).toBe(1);
  const change = (what: Partial<ImageLook>) =>
    page.evaluate((to) => globalThis.__images?.set("hero", to), what);
  const tint = async (): Promise<void> => {
    await change({ image: SOLID.image, tint: "#f80" });
    expect(await elements(page)).toBeGreaterThan(1);
  };
  await tint();
  await change({ tint: undefined });
  expect(await elements(page)).toBe(1);
  await tint();
  await change({ tint: "#FFF" });
  expect(await elements(page)).toBe(1);
  await tint();
  // Not loaded: the old picture hides at once, its tint too.
  await page.route("**/never.png", () => undefined);
  await change({ image: { kind: "image", key: "never", url: "/never.png" } });
  expect(await elements(page)).toBe(1);
  await settle(page);
  const empty = await shot(page);
  await tint();
  await end.evaluate((stop) => stop?.());
  await settle(page);
  expect(await elements(page)).toBe(0);
  await expect(page.locator("filter")).toHaveCount(0);
  expect(await apart(page, await shot(page), empty)).toEqual({ max: 0, pixels: 0 });
});

test("no picture of the screen is empty or has the old colour when the tint changes", async ({ page }) => {
  // The white part of the file. A mark of the page takes the same colour at the same time.
  const snow = { image: { kind: "image", key: "sheet", url: "/sheet.png" }, frame: [0, 16, 16, 8], w: 120 } as const;
  await page.evaluate((image) => globalThis.__images?.preload(image), snow.image);
  await page.evaluate((look) => {
    document.body.style.background = "#000";
    const mark = document.createElement("div");
    mark.id = "mark";
    mark.style.cssText = "position:fixed;left:0;top:0;width:40px;height:40px;z-index:99;background:#fff";
    document.body.append(mark);
    globalThis.__images?.spawn("hero", look, [0, 0], 1, 0.5);
  }, snow);
  await expect.poll(async () => (await colorsAt(page, [[0, 0]]))[0], "the picture is there").toBe("255 255 255");
  const stop = await film(page, [[0, 0], [20 - VIEWPORT.width / 2, 20 - VIEWPORT.height / 2]]);
  await page.evaluate(async () => {
    const tints = [undefined, "#f00", "#0f0", undefined, "#00f", "#fff", "#ff0"] as const;
    for (let step = 0; step < 42; step += 1) {
      const tint = tints[step % tints.length];
      globalThis.__images?.set("hero", { tint });
      const mark = document.getElementById("mark");
      if (mark) mark.style.background = tint ?? "#fff";
      // Several pictures for each colour: the capture has the time to see the first one.
      for (let left = 4; left > 0; left -= 1) await new Promise(requestAnimationFrame);
    }
  });
  const seen = await stop();
  expect(new Set(seen.map(([, mark]) => mark)).size).toBe(5);
  expect(seen.filter(([hero, mark]) => hero !== mark)).toEqual([]);
});

test("a tinted picture stays until the first picture of the next scene", async ({ page }) => {
  // The next scene draws red over green at the same place. White is the empty page.
  await page.evaluate(() => globalThis.__images?.preload({ kind: "image", key: "next", url: "/next.png" }));
  const snow = { image: { kind: "image", key: "sheet", url: "/sheet.png" }, frame: [0, 16, 16, 8], w: 120, tint: "#00f" } as const;
  await page.evaluate((image) => globalThis.__images?.preload(image), snow.image);
  await page.evaluate((look) => globalThis.__images?.spawn("hero", look, [0, 0], 1, 0.5), snow);
  await expect.poll(async () => (await colorsAt(page, [[0, 0]]))[0], "the tinted picture is there").not.toBe("255 255 255");
  const stop = await film(page, [[0, 0]]);
  // In a frame, after the game ran: the browser draws the leaving scene once more, when its actors are gone.
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await globalThis.__images?.go("ready");
  });
  await expect.poll(async () => (await colorsAt(page, [[0, 0]]))[0]).toBe("255 0 0");
  const seen = new Set((await stop()).flat());
  expect([seen.has("255 0 0"), seen.has("255 255 255")]).toEqual([true, false]);
});
