/** A layer covers the pixels that gwen gives to its viewport (#99). Real build, real Chromium, the pixels it paints. */
import { chromium, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Sides } from "../../fixtures/app-views/src/plugins/lab.js";

/** The colour of a layer of `main`, then of `right`, on white. */
const COLORS = ["127 255 127", "127 127 255"];

/** The colours of a line of the game, across the cut: each one, with its first pixel and the one after its last. */
async function runsOf(page: Page, down: boolean) {
  const picture = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ picture: data, down: asked }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (context === null) throw new Error("no 2d context");
      context.drawImage(bitmap, 0, 0);
      const { data: rgba } = asked ? context.getImageData(9, 0, 1, bitmap.height) : context.getImageData(0, 9, bitmap.width, 1);
      const runs: { color: string; sides: [number, number] }[] = [];
      for (let i = 0; i < rgba.length / 4; i += 1) {
        const color = rgba.slice(i * 4, i * 4 + 3).join(" ");
        const last = runs.at(-1);
        if (last?.color === color) last.sides[1] = i + 1;
        else runs.push({ color, sides: [i, i + 1] });
      }
      // The page after the game.
      if (runs.at(-1)?.color === "255 255 255") runs.pop();
      return runs;
    },
    { picture, down },
  );
}

interface Shown {
  readonly kind: string;
  /** The side of the game across the cut, in CSS pixels. */
  readonly size: number;
  readonly at: number;
  readonly down: boolean;
  /** With a camera on each viewport. */
  readonly filmed: boolean;
}

/** Cuts the game in two and shows its layers of one kind, once two pictures are drawn. Returns what gwen gives. */
const show = (page: Page, shown: Shown): Promise<Sides[]> =>
  page.evaluate(async ({ kind, size, at, down, filmed }) => {
    const lab = window.viewsLab;
    if (lab === undefined) throw new Error("no lab");
    document.body.style.cssText += down ? `width:300px;height:${size}px` : `width:${size}px;height:300px`;
    lab.film(filmed);
    lab.cut(at, down);
    for (const layer of document.querySelectorAll<HTMLElement>("[data-gwen-layer]"))
      layer.style.display = layer.dataset.gwenLayer?.includes(`:${kind}-`) ? "" : "none";
    const picture = () => new Promise((done) => requestAnimationFrame(done));
    for (let i = 0; i < 3; i += 1) await picture();
    return lab.given(down);
  }, shown);

/** The place of world (0, 0) in each world layer, in pixels of the screen, across the cut. */
const middlesOf = (page: Page, down: boolean): Promise<number[]> =>
  page.evaluate((over) => {
    const slots = document.querySelectorAll('[data-gwen-layer*=":world-"] [data-gwen-slot]');
    return [...slots].map((slot) => slot.getBoundingClientRect()[over ? "top" : "left"] * devicePixelRatio);
  }, down);

/** What the page allocates in a frame, in bytes. It counts what is freed at once too. */
async function frameBytes(page: Page): Promise<number> {
  const frames = (count: number) =>
    page.evaluate(async (all) => {
      for (let i = 0; i < all; i += 1) await new Promise((done) => requestAnimationFrame(done));
    }, count);
  // The browser compiles the loop once it is warm: a loop that is not compiled allocates.
  await frames(200);
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.startSampling", {
    samplingInterval: 512,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await frames(100);
  const { profile } = await session.send("HeapProfiler.stopSampling");
  const sum = ({ selfSize, children }: typeof profile.head): number =>
    children.reduce((total, child) => total + sum(child), selfSize);
  return sum(profile.head) / 100;
}

/**
 * The game in a browser of this density. `deviceScaleFactor` is not one: Chromium then rounds a side to a whole CSS
 * pixel, and scales the picture. On a screen, it rounds to a pixel of the screen.
 */
async function onScreen(density: number, look: (page: Page) => Promise<void>): Promise<void> {
  const args = [`--force-device-scale-factor=${density}`, "--window-size=1100,1100"];
  const browser = await chromium.launch({ args });
  try {
    // The size and the density are those of the window, not those of the project.
    const page = await browser.newPage({ viewport: null, deviceScaleFactor: undefined, isMobile: undefined });
    await page.goto("http://127.0.0.1:4190/");
    await page.waitForFunction(() => window.viewsLab !== undefined && document.querySelectorAll("[data-gwen-slot]").length === 4);
    expect(await page.evaluate(() => devicePixelRatio)).toBe(density);
    await look(page);
  } finally {
    await browser.close();
  }
}

test("at density 2, two halves of a game of 401: the first layer ends at the pixel 402", () =>
  onScreen(2, async (page) => {
    await show(page, { kind: "world", size: 401, at: 0.5, down: false, filmed: false });
    const [green, blue] = COLORS;
    expect(await runsOf(page, false)).toEqual([
      { color: green, sides: [0, 402] },
      { color: blue, sides: [402, 802] },
    ]);
  }));

test("a frame makes no rectangle for a viewport", () =>
  onScreen(1.5, async (page) => {
    const two = await frameBytes(page);
    await page.evaluate(() => window.viewsLab?.add(1000));
    const many = await frameBytes(page);
    process.stdout.write(`VIEWPORT_BYTES ${JSON.stringify({ two, many, each: (many - two) / 1000 })}\n`);
    // Each viewport costs 31 bytes, as before. With a rectangle for each one: 106 or more.
    expect((many - two) / 1000).toBeLessThan(60);
  }));

for (const density of [1, 1.25, 1.5, 2])
  for (const kind of ["world", "screen"])
    test(`at density ${density}, ${kind} layers of two viewports cover the pixels of these viewports`, () =>
      onScreen(density, async (page) => {
        const wrong: string[] = [];
        for (const down of [false, true])
          for (const size of [401, 402, 403, 1004])
            for (const at of [0.5, 0.8, 0.3])
              for (const filmed of [false, true]) {
                const given = await show(page, { kind, size, at, down, filmed });
                const seen = JSON.stringify(await runsOf(page, down));
                const wanted = JSON.stringify(given.map((sides, i) => ({ color: COLORS[i], sides })));
                const which = `${size} at ${at}${down ? " down" : ""}${filmed ? " filmed" : ""}`;
                const middles = kind === "world" ? await middlesOf(page, down) : [];
                middles.forEach((middle, i) => {
                  const [from, to] = given[i] ?? [0, 0];
                  // The browser keeps a side to 1/64 of a CSS pixel.
                  if (Math.abs(middle - (from + to) / 2) > 0.05) wrong.push(`${which}: the middle is ${middle}, of ${from} to ${to}`);
                });
                if (seen !== wanted) wrong.push(`${which}: ${seen}, not ${wanted}`);
              }
        expect(wrong).toEqual([]);
      }));
