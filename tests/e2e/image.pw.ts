/** What `useImage` paints (#62). Real build of a game that imports `#gwen/visual`, real Chromium, pixels. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import type { ImageLook } from "../../src/visual.js";
import { colorsAt, painted, VIEWPORT } from "./support/pixels.js";
import type { Point } from "./support/pixels.js";

const IMAGES = "http://127.0.0.1:4188/";
const PUBLIC = new URL("../../fixtures/app-images/public/", import.meta.url);
const ref = (url: string) => ({ kind: "image", key: url, url }) as const;
/** 32 x 24, black but for `MAN` and, from row 16, a white part and a clear one. */
const SHEET = ref("/sheet.png");
/** 16 x 8: red and blue, over yellow and cyan. */
const MAN = [8, 4, 16, 8] as const;
const SNOW = [0, 16, 16, 8] as const;
/** 40 x 20: red, then blue. */
const WIDE = ref("/wide.png");

const [RED, BLUE, YELLOW, CYAN, WHITE] = ["255 0 0", "0 0 255", "255 255 0", "0 255 255", "255 255 255"];

type Looks = Record<string, { at: Point; look: ImageLook; scale?: number }>;

/** Spawns one actor for each look. */
const spawn = (page: Page, looks: Looks) =>
  page.evaluate((all) => {
    for (const [name, { at, look, scale }] of Object.entries(all)) globalThis.__images?.spawn(name, look, at, scale);
  }, looks);
const set = (page: Page, name: string, change: Partial<ImageLook>) =>
  page.evaluate(([to, what]) => globalThis.__images?.set(to, what), [name, change] as const);
/** Two pictures of the screen later, every write is painted. */
const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const load = (page: Page, ...urls: string[]) =>
  page.evaluate((all) => Promise.all(all.map((url) => globalThis.__images?.preload({ kind: "image", key: url, url }))), urls);
const boxes = async (page: Page, looks: Looks, side = 100) => {
  await settle(page);
  const found = await painted(page, Object.values(looks).map(({ at }) => at), side);
  return Object.fromEntries(Object.keys(looks).map((name, index) => [name, found[index]?.box]));
};

/** The requests of `url` wait until `open` gives them `file`, or a failure. */
async function gate(page: Page, url: string) {
  const waiting: Route[] = [];
  await page.route(url, (route) => void waiting.push(route));
  return {
    asked: () => expect.poll(() => waiting.length, `${url} is asked`).toBeGreaterThan(0),
    open: async (file?: string) => {
      const body = file === undefined ? undefined : readFileSync(new URL(file, PUBLIC));
      for (const route of waiting.splice(0))
        await (body === undefined ? route.abort() : route.fulfill({ body, contentType: "image/png" }));
    },
  };
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto(IMAGES);
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs").toBe(true);
});

test("the size: of the part, of the whole file, by its ratio, or of one copy, and again on a set", async ({ page }) => {
  await load(page, SHEET.url, WIDE.url);
  const looks: Looks = {
    whole: { at: [-500, 0], look: { image: WIDE } },
    part: { at: [-400, 0], look: { image: SHEET, frame: MAN } },
    width: { at: [-300, 0], look: { image: WIDE, w: 80 } },
    height: { at: [-200, 0], look: { image: SHEET, frame: MAN, h: 32 } },
    copy: { at: [-100, 0], look: { image: SHEET, frame: MAN, repeat: [20, 10] } },
    row: { at: [0, 0], look: { image: SHEET, frame: MAN, repeat: [20, 10], w: 80 } },
    column: { at: [100, 0], look: { image: WIDE, repeat: [20, 10], h: 30 } },
    corner: { at: [200, 0], look: { image: WIDE, anchor: [0, 0] } },
    beside: { at: [300, 0], look: { image: WIDE, anchor: [0.5, 2] } },
    small: { at: [400, 0], look: { image: SHEET, frame: MAN, w: 0.5 }, scale: 80 },
  };
  await spawn(page, looks);
  expect(await boxes(page, looks)).toEqual({
    whole: "40x20@-520,-10",
    part: "16x8@-408,-4",
    width: "80x40@-340,-20",
    height: "64x32@-232,-16",
    copy: "20x10@-110,-5",
    row: "80x10@-40,-5",
    column: "20x30@90,-15",
    corner: "40x20@200,0",
    beside: "40x20@280,-40",
    small: "40x20@380,-10",
  });
  await set(page, "width", { w: 20 });
  await set(page, "part", { frame: [8, 4, 8, 8] });
  await set(page, "height", { w: 10 });
  expect(await boxes(page, looks)).toMatchObject({
    width: "20x10@-310,-5",
    part: "8x8@-404,-4",
    height: "10x32@-205,-16",
  });
});

test("a part of a file shows nothing of what is around it, and a flip does not move it", async ({ page }) => {
  await load(page, SHEET.url);
  const at = (x: number): Point[] => [[x, 0], [x + 79, 0], [x, 39], [x + 79, 39]];
  const look = { image: SHEET, frame: MAN, w: 80, anchor: [0, 0] } as const;
  await spawn(page, {
    plain: { at: [-400, 0], look },
    x: { at: [-200, 0], look: { ...look, flipX: true } },
    y: { at: [0, 0], look: { ...look, flipY: true } },
    both: { at: [200, 0], look: { ...look, flipX: true, flipY: true } },
  });
  await settle(page);
  expect(await colorsAt(page, [-400, -200, 0, 200].flatMap(at))).toEqual(
    [
      [RED, BLUE, YELLOW, CYAN],
      [BLUE, RED, CYAN, YELLOW],
      [YELLOW, CYAN, RED, BLUE],
      [CYAN, YELLOW, BLUE, RED],
    ].flat(),
  );
  const found = await painted(page, [[-360, 20], [-160, 20], [40, 20], [240, 20]]);
  expect(found.map(({ box }) => box)).toEqual(["80x40@-400,0", "80x40@-200,0", "80x40@0,0", "80x40@200,0"]);
});

test("repeat: copies of the part from the top left corner, the last ones cut, and a flip turns it all", async ({ page }) => {
  await load(page, SHEET.url, WIDE.url);
  const wall = { image: SHEET, frame: MAN, repeat: [32, 16], w: 80, h: 24, anchor: [0, 0] } as const;
  await spawn(page, {
    wall: { at: [-400, 0], look: wall },
    flipped: { at: [-200, 0], look: { ...wall, w: 72, flipX: true } },
    file: { at: [0, 0], look: { image: WIDE, repeat: [40, 20], w: 60, h: 40, anchor: [0, 0] } },
    cut: { at: [200, 0], look: { ...wall, w: 24, h: 8 } },
    tiny: { at: [300, 0], look: { ...wall, repeat: [0.4, 0.2], w: 1, h: 0.3 }, scale: 80 },
  });
  const row = (x: number, y: number): Point[] => [2, 18, 34, 50, 66].map((step) => [x + step, y]);
  await settle(page);
  expect(await colorsAt(page, row(-400, 2))).toEqual([RED, BLUE, RED, BLUE, RED]);
  expect(await colorsAt(page, row(-400, 10))).toEqual([YELLOW, CYAN, YELLOW, CYAN, YELLOW]);
  expect(await colorsAt(page, row(-400, 18))).toEqual([RED, BLUE, RED, BLUE, RED]);
  // The last copy, cut at 8 units, is the first one here.
  expect(await colorsAt(page, [[-198, 2], [-190, 2], [-174, 2]])).toEqual([RED, BLUE, RED]);
  expect(await colorsAt(page, [[2, 2], [22, 2], [42, 22], [58, 38]])).toEqual([RED, BLUE, RED, RED]);
  expect(await colorsAt(page, [[202, 2], [214, 2], [218, 2]])).toEqual([RED, RED, BLUE]);
  expect(await colorsAt(page, [[302, 2], [318, 2], [334, 2], [302, 10], [302, 18]])).toEqual([RED, BLUE, RED, YELLOW, RED]);
  const found = await painted(page, [[-360, 12], [-160, 12], [30, 20], [212, 4], [340, 12]], 100);
  expect(found.map(({ box }) => box)).toEqual(["80x24@-400,0", "72x24@-200,0", "60x40@0,0", "24x8@200,0", "80x24@300,0"]);
});

test("tint multiplies the colours and keeps what is clear, and goes away with undefined", async ({ page }) => {
  await load(page, SHEET.url);
  const look = { w: 80, h: 40, image: SHEET } as const;
  await spawn(page, {
    snow: { at: [-300, 0], look: { ...look, frame: SNOW, tint: "#f80" } },
    man: { at: [-100, 0], look: { ...look, frame: MAN, tint: "#0088ff" } },
    clear: { at: [100, 0], look: { ...look, frame: [16, 16, 16, 8], tint: "#f00" } },
    wall: { at: [300, 0], look: { ...look, frame: SNOW, repeat: [8, 4], tint: "#0f0" } },
  });
  const at: Point[] = [[-300, 0], [-120, -10], [-80, -10], [-120, 10], [100, 0], [300, 0]];
  await settle(page);
  expect(await colorsAt(page, at)).toEqual(["255 136 0", "0 0 0", BLUE, "0 136 0", WHITE, "0 255 0"]);
  await set(page, "man", { tint: "#fff" });
  await set(page, "snow", { tint: undefined });
  await settle(page);
  // White on white: the snow is not seen, and the man has its colours.
  expect(await colorsAt(page, at.slice(0, 4))).toEqual([WHITE, RED, BLUE, YELLOW]);
});

test("pixelated keeps hard pixels, for its whole life", async ({ page }) => {
  await load(page, SHEET.url);
  const look = { image: SHEET, frame: MAN, w: 80 } as const;
  await spawn(page, {
    hard: { at: [-200, 0], look: { ...look, pixelated: true } },
    soft: { at: [0, 0], look },
    tinted: { at: [200, 0], look: { ...look, pixelated: true, tint: "#fff" } },
  });
  await set(page, "hard", { pixelated: false });
  await set(page, "soft", { pixelated: true });
  const middle = (x: number): Point[] => [[x - 1, -10], [x, -10]];
  await settle(page);
  expect(await colorsAt(page, [...middle(-200), ...middle(200)])).toEqual([RED, BLUE, RED, BLUE]);
  expect(await colorsAt(page, middle(0))).not.toEqual([RED, BLUE]);
});

test("nothing is drawn until the file is there, then the look as it is now", async ({ page }) => {
  await load(page, WIDE.url);
  const slow = await gate(page, "**/slow.png");
  const at: Point = [0, 0];
  await spawn(page, { hero: { at, look: { image: ref("/slow.png"), frame: MAN } } });
  await slow.asked();
  expect(await boxes(page, { hero: { at, look: { image: SHEET } } })).toEqual({ hero: "nothing" });
  await set(page, "hero", { frame: [8, 4, 16, 4], w: 80, flipX: true });
  await slow.open("sheet.png");
  await expect.poll(async () => (await painted(page, [at]))[0]?.box).toBe("80x20@-40,-10");
  expect(await colorsAt(page, [[-38, 0], [38, 0]])).toEqual([BLUE, RED]);
});

test("a set of another file hides the old one at once, and an old load that ends shows nothing", async ({ page }) => {
  await load(page, SHEET.url);
  const [first, second] = [await gate(page, "**/first.png"), await gate(page, "**/second.png")];
  const hero: Looks = { hero: { at: [0, 0], look: { image: SHEET, frame: MAN, w: 80 } } };
  await spawn(page, hero);
  expect(await boxes(page, hero)).toEqual({ hero: "80x40@-40,-20" });
  await set(page, "hero", { image: ref("/first.png") });
  await first.asked();
  expect(await boxes(page, hero)).toEqual({ hero: "nothing" });
  await set(page, "hero", { image: ref("/second.png"), frame: [0, 0, 40, 20] });
  await second.asked();
  await first.open("sheet.png");
  // Its load has ended when the game has it too.
  await load(page, "/first.png");
  expect(await boxes(page, hero)).toEqual({ hero: "nothing" });
  await second.open("wide.png");
  await expect.poll(() => boxes(page, hero)).toEqual({ hero: "80x40@-40,-20" });
  expect(await colorsAt(page, [[-20, 0], [20, 0]])).toEqual([RED, BLUE]);
});

test("a file that cannot be loaded is told once on engine.errors, and preloadImage rejects", async ({ page }) => {
  const unhandled: string[] = [];
  page.on("pageerror", ({ message }) => unhandled.push(message));
  const errors = () => page.evaluate(() => globalThis.__images?.errors);
  const lost = await gate(page, "**/lost.png");
  const at = [0, 0] as const;
  await spawn(page, { a: { at, look: { image: ref("/lost.png") } }, b: { at, look: { image: ref("/lost.png") } } });
  await lost.asked();
  await lost.open();
  await expect.poll(errors).toEqual(['RENDERER:IMAGE_LOAD_FAILED The picture "/lost.png" is not drawn.']);
  // A set of the rest does not ask again.
  await set(page, "a", { frame: [0, 0, 1, 1] });
  await settle(page);
  expect(await errors()).toHaveLength(1);

  const code = page.evaluate(() =>
    globalThis.__images?.preload({ kind: "image", key: "gone", url: "/lost.png" }).then(
      () => "loaded",
      (error: unknown) => Reflect.get(Object(error), "code"),
    ),
  );
  await lost.asked();
  await lost.open();
  expect(await code).toBe("RENDERER:IMAGE_LOAD_FAILED");
  expect(await errors()).toHaveLength(1);
  expect(unhandled).toEqual([]);
});

for (const end of ["the actor is gone", "the engine is stopped"] as const)
  test(`a file that cannot be loaded is not told when ${end}`, async ({ page }) => {
    const unhandled: string[] = [];
    page.on("pageerror", ({ message }) => unhandled.push(message));
    const lost = await gate(page, "**/lost.png");
    await page.evaluate((how) => {
      const images = globalThis.__images;
      const image = { kind: "image", key: "lost", url: "/lost.png" } as const;
      const despawn = images?.spawn("hero", { image }, [0, 0]);
      return how === "the actor is gone" ? despawn?.() : images?.stop();
    }, end);
    await expect(page.locator("body"), "the actor has ended").toHaveAttribute("data-gone", "hero");
    await lost.asked();
    const failed = page.waitForEvent("requestfailed");
    await lost.open();
    await failed;
    await settle(page);
    expect(await page.evaluate(() => globalThis.__images?.errors)).toEqual([]);
    expect(unhandled).toEqual([]);
  });

for (const scene of ["ready", "late"] as const)
  test(`the first frame of a scene ${scene === "ready" ? "shows a preloaded picture" : "misses a picture that is not preloaded"}`, async ({ page }) => {
    const asked: string[] = [];
    await page.route("**/next.png", async (route) => {
      asked.push(route.request().url());
      await new Promise((done) => setTimeout(done, 300));
      await route.fallback();
    });
    // Every picture that Chromium paints. The one of the scene is red, over a green box of its size.
    const session = await page.context().newCDPSession(page);
    const frames: string[] = [];
    session.on("Page.screencastFrame", ({ data, sessionId }) => {
      frames.push(data);
      void session.send("Page.screencastFrameAck", { sessionId });
    });
    await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.evaluate((to) => globalThis.__images?.go(to), scene);
    await expect.poll(async () => (await colorsAt(page, [[0, 0]]))[0]).toBe(RED);
    await session.send("Page.stopScreencast");
    const seen = await page.evaluate(async (all) => {
      const colors = new Set<string>();
      for (const data of all) {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
        context?.drawImage(bitmap, 0, 0);
        const pixel = context?.getImageData(bitmap.width / 2, bitmap.height / 2, 1, 1).data.slice(0, 3);
        colors.add([...(pixel ?? [])].map((part) => (part > 127 ? 255 : 0)).join(" "));
      }
      return [...colors].filter((color) => color !== "255 255 255");
    }, frames);
    expect(seen).toEqual(scene === "ready" ? [RED] : ["0 255 0", RED]);
    expect(asked).toHaveLength(1);
  });

test("a preloaded file of another origin is drawn with no other request", async ({ page }) => {
  let allowed = true;
  await page.route("http://cdn.test/wide.png", (route) =>
    allowed
      ? route.fulfill({
          body: readFileSync(new URL("wide.png", PUBLIC)),
          contentType: "image/png",
          headers: { "access-control-allow-origin": "*" },
        })
      : route.abort(),
  );
  const url = "http://cdn.test/wide.png";
  await load(page, url);
  allowed = false;
  const looks: Looks = {
    hero: { at: [0, 0], look: { image: ref(url), w: 80 } },
    wall: { at: [200, 0], look: { image: ref(url), frame: [0, 0, 20, 20], repeat: [10, 10], w: 80, tint: "#f00" } },
  };
  await spawn(page, looks);
  expect(await boxes(page, looks)).toEqual({ hero: "80x40@-40,-20", wall: "80x10@160,-5" });
});
