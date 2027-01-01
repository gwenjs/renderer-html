/** An SVG in copies, in WebKit: as sharp as the screen, whatever the size that its file says (#145). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { pace } from "./support/pace.js";
import { apart, shot, VIEWPORT } from "./support/pixels.js";
import { black, ref, spawn, start, wrong } from "./support/walls.js";

const COLOURS = ["#f00", "#0f0", "#00f", "#ff0", "#0ff", "#f0f", "#000", "#f80"];
/** Eight squares of 10 and a disc: 40 by 20. */
const TILE =
  COLOURS.map((fill, i) => `<rect x="${(i % 4) * 10}" y="${i < 4 ? 0 : 10}" width="10" height="10" fill="${fill}"/>`).join("") +
  `<circle cx="20" cy="10" r="6" fill="#fff"/>`;
const file = (w: number, h: number, inside = TILE, box = "0 0 40 20") =>
  ref(`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}">${inside}</svg>`)}`);
/** Two copies by two, drawn once. */
const ONCE = file(80, 40, [0, 40].flatMap((x) => [0, 20].map((y) => `<g transform="translate(${x} ${y})">${TILE}</g>`)).join(""), "0 0 80 40");

/** Then 15 pictures: one drawn with more pixels than it needs waits for 10 calm ones. */
const camera = (page: Page, zoom: number, viewport = "main"): Promise<void> =>
  page.evaluate(
    async ([much, id]) => {
      globalThis.__images?.camera(much, 0, id);
      for (let i = 0; i < 15; i += 1) await new Promise((done) => requestAnimationFrame(done));
    },
    [zoom, viewport] as const,
  );
/** For each picture, how many pixels WebKit draws for one of the file. 1: the file as it is. */
const steps = (page: Page): Promise<number[]> =>
  page.locator("[data-gwen-slot] *").evaluateAll((all) =>
    all.flatMap((el) => {
      const painted = el instanceof HTMLElement ? el.style.backgroundImage : "";
      return painted ? [Math.round(1e3 / Number(/ ([\d.]+)x\)/.exec(painted)?.[1] ?? 1)) / 1e3] : [];
    }),
  );

for (const density of [1, 2, 3])
  test.describe(`at a density of ${density}`, () => {
    test.use({ deviceScaleFactor: density, viewport: VIEWPORT });

    test("it has the pixels of the same drawing made once", async ({ page }) => {
      await start(page);
      const found: Record<string, number> = {};
      const walls = { "its size": file(40, 20), "a larger file": file(320, 160), "a large file": file(2000, 1000) };
      for (const zoom of [1, 2]) {
        await camera(page, zoom);
        const one = await page.evaluateHandle(async (image) => {
          await globalThis.__images?.preload(image);
          return globalThis.__images?.spawn("once", { image }, [0, 0]);
        }, ONCE);
        await camera(page, zoom);
        const wanted = await shot(page);
        await one.evaluate((end) => end?.());
        for (const [name, image] of Object.entries(walls)) {
          const wall = await page.evaluateHandle(async (of) => {
            await globalThis.__images?.preload(of);
            return globalThis.__images?.spawn("wall", { image: of, w: 80, h: 40, repeat: [40, 20] }, [0, 0]);
          }, image);
          await camera(page, zoom);
          found[`${name}, zoom ${zoom}`] = (await apart(page, await shot(page), wanted)).max;
          await wall.evaluate((end) => end?.());
        }
      }
      // 1 of 255, on a few pixels: the factor is a millionth less than whole, so that no copy takes one pixel more.
      expect(Object.keys(found)).toHaveLength(6);
      expect(Object.entries(found).filter(([, most]) => most > 1)).toEqual([]);
    });

    test("no line between two copies with odd sides, nor at a zoom that is not whole", async ({ page }) => {
      const walls = {
        "odd copies": { at: [-150, -60], w: 111, h: 63, repeat: [37, 21], image: black(300, 150) },
        "an odd file": { at: [0, -60], w: 80, h: 40, repeat: [40, 20], image: black(37, 91) },
        "both odd": { at: [150, -60], w: 99, h: 51, repeat: [33, 17], image: black(333, 77) },
        "a large file": { at: [-100, 60], w: 75, h: 50, repeat: [25, 25], image: black(2000, 2000) },
        "copies that are not whole": { at: [60, 60], w: 62.5, h: 37.5, repeat: [12.5, 7.5], image: black(50, 30) },
      } as const;
      await start(page);
      await spawn(page, Object.entries(walls).map(([name, { at, ...look }]) => [name, look, at]));
      const lines: Record<string, number> = {};
      for (const zoom of [1, 1.37, 2, 2.6, 3]) {
        await camera(page, zoom);
        for (const [name, of] of Object.entries(await wrong(page, walls, zoom))) lines[`${name}, zoom ${zoom}`] = of.lines + of.around;
      }
      expect(Object.entries(lines).filter(([, count]) => count > 0)).toEqual([]);
    });
  });

test.describe("the number of pixels for one of the file", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  const look = { image: file(40, 20), w: 80, h: 40, repeat: [40, 20] } as const;

  test("a camera that comes slowly nearer writes it twice in 120 pictures, and one that trembles once", async ({ page }) => {
    await start(page);
    await spawn(page, [["wall", look, [0, 0]]]);
    // The test gives the frames. The engine draws between two steps: near 60 pictures a second, but not on it, a camera
    // that trembles looks calm for 12 of them about once a second, and the number of writes depends on the machine.
    const game = await pace(page, 50);
    const writes = (zooms: number[]) =>
      page.evaluate(async ([all, { frame }]) => {
        const el = [...document.querySelectorAll<HTMLElement>("[data-gwen-slot] *")].find((one) => one.style.backgroundImage);
        if (!el) throw new Error("no wall");
        let [before, changes, written] = [el.style.backgroundImage, 0, 0];
        // It is called once after each picture that wrote.
        new MutationObserver(() => (written += 1)).observe(el, { attributeFilter: ["style"] });
        for (const zoom of all) {
          globalThis.__images?.camera(zoom);
          await frame();
          if (el.style.backgroundImage !== before) changes += 1;
          before = el.style.backgroundImage;
        }
        return { written, changes };
      }, [zooms, game] as const);
    const stay = (zoom: number) => writes(Array.from({ length: 15 }, () => zoom));
    await stay(1);
    expect(await steps(page)).toEqual([2]);
    expect(await writes(Array.from({ length: 120 }, (_, i) => 1 + (2 * (i + 1)) / 120))).toEqual({ written: 2, changes: 2 });
    await stay(3);
    expect(await steps(page)).toEqual([8]);
    await stay(2);
    expect(await steps(page)).toEqual([4]);
    expect(await writes(Array.from({ length: 60 }, (_, i) => 2 + (i % 2 ? 0.3 : -0.3)))).toEqual({ written: 1, changes: 1 });
    expect(await steps(page)).toEqual([8]);
    await stay(1);
    expect(await steps(page)).toEqual([2]);
  });

  test("it follows the scale of the actor, and the density of the screen that the window moves to", async ({ page }) => {
    await start(page);
    await page.evaluate(async (of) => {
      await globalThis.__images?.preload(of.image);
      globalThis.__images?.spawn("wall", of, [0, 0], 3);
      // A hair larger than a step: it stays on it.
      globalThis.__images?.spawn("hair", of, [0, 200], 1.005);
    }, look);
    await camera(page, 1);
    expect(await steps(page)).toEqual([8, 2]);
    const move = (to: number) => page.evaluate((ratio) => void Object.defineProperty(globalThis, "devicePixelRatio", { value: ratio, configurable: true }), to);
    await move(1);
    await camera(page, 1);
    expect(await steps(page)).toEqual([4, 1]);
    await move(3);
    await camera(page, 1);
    expect(await steps(page)).toEqual([12, 3]);
  });

  test("each viewport has its own", async ({ page }) => {
    await start(page);
    await spawn(page, [["wall", look, [0, 0]]]);
    await page.evaluate(() => globalThis.__images?.cut(true));
    await camera(page, 1);
    await camera(page, 4, "right");
    expect(await steps(page)).toEqual([2, 8]);
  });

  test("a large file is drawn with few pixels, a copy takes 4 million at most, and a file with odd sides is never drawn with less than its own", async ({ page }) => {
    await start(page);
    const small = { w: 200, h: 200, repeat: [100, 100] } as const;
    await spawn(page, [
      ["large", { ...small, image: file(2000, 2000) }, [-300, 0]],
      ["odd", { ...small, image: file(1999, 997) }, [0, 0]],
      ["wide", { w: 1000, h: 1000, repeat: [1000, 1000], image: file(1000, 1000) }, [0, 0]],
      // Twice 0.8 would be too many pixels: the file as it is has more than 0.8.
      ["huge", { w: 800, h: 800, repeat: [800, 800], image: file(4000, 4000) }, [0, 0]],
      ["stretched", { w: 80, h: 60, repeat: [40, 60], image: file(40, 20) }, [0, 0]],
    ]);
    await camera(page, 4);
    expect(await steps(page)).toEqual([0.4, 1, 2, 1, 24]);
    await camera(page, 1);
    expect(await steps(page)).toEqual([0.1, 1, 2, 0.4, 6]);
  });

  test("a Safari that does not know the value keeps the file as it is", async ({ page }) => {
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (name: string, value?: string) => !value?.includes("image-set") && (value === undefined ? supports(name) : supports(name, value));
    });
    await start(page);
    await spawn(page, [["wall", look, [0, 0]]]);
    await camera(page, 1);
    expect(await steps(page)).toEqual([1]);
    expect(await page.locator("[data-gwen-slot] *").first().evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("cross-fade(url(");
  });
});
