/**
 * What a player sees of the layers while the element of a game changes its size (#105): each picture, in Chromium. With no
 * canvas, no layer is stretched. With one, the layers are stretched as much as the canvas.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { errorsOf, giveCss, open, picturesOf, settle } from "./support/stretched.js";
import type { Picture } from "./support/stretched.js";

const NARROW = "left: 0; top: 0; width: 400px; height: 300px";
const canvas = (page: Page, there: boolean) => page.evaluate((on) => window.stretchedLab?.canvas(on), there);
/** Gives the element a size of 640 by 360, another ratio on each side, then lets a transition of 300 ms end. */
const widen = (page: Page) => () =>
  page.evaluate(async () => {
    const game = document.getElementById("game");
    if (game) Object.assign(game.style, { width: "640px", height: "360px" });
    await Promise.all(game?.getAnimations().map(({ finished }) => finished) ?? []);
  });

const GESTURES = {
  "one change": { css: NARROW, sizes: 1, run: widen },
  "a transition": { css: `${NARROW}; transition: width 300ms linear, height 300ms linear`, sizes: 5, run: widen },
  "a window that is dragged": {
    css: "left: 0; top: 0; width: 100vw; height: 100vh",
    sizes: 5,
    run: (page: Page) => async () => {
      for (let step = 1; step <= 12; step += 1) {
        await page.setViewportSize({ width: 800 - step * 20, height: 600 - step * 10 });
        // The page paints this size before the next one: Chromium makes one of the sizes that come together.
        await settle(page, 2);
      }
    },
  },
} as const;
type Gesture = keyof typeof GESTURES;
const ALL: readonly Gesture[] = ["one change", "a transition", "a window that is dragged"];

/** The pictures of a gesture. A test with too few sizes proves nothing: it is an error. */
async function record(page: Page, name: Gesture): Promise<Picture[]> {
  const { sizes, run } = GESTURES[name];
  const pictures = await picturesOf(page, run(page));
  expect(new Set(pictures.map(({ element }) => element.join())).size).toBeGreaterThanOrEqual(sizes);
  expect(await errorsOf(page)).toEqual([]);
  return pictures;
}
async function play(page: Page, name: Gesture, search: string, withCanvas: boolean): Promise<Picture[]> {
  await page.setViewportSize({ width: 800, height: 600 });
  await open(page, search, GESTURES[name].css);
  if (withCanvas) await canvas(page, true);
  return record(page, name);
}
/** The same scale on each side. 0.004 is 3 pixels of a game of 800: a layer that does not follow is off by 0.008 or more. */
const same = (a: Picture["layer"], b: Picture["layer"], by = 0.004) => a.every((scale, side) => Math.abs(scale - (b[side] ?? 0)) <= by);
const stretched = (pictures: Picture[]) => pictures.filter(({ layer }) => !same(layer, [1, 1], 0.002));
const apart = (pictures: Picture[]) => pictures.filter(({ layer, canvas: other = [0, 0] }) => !same(layer, other));

for (const [search, name] of [["", "by default"], ["?element", "from a provider of the game"]] as const)
  for (const gesture of ALL) {
    test(`the size of its element, ${name}, no canvas, ${gesture}: no picture is stretched`, async ({ page }) => {
      expect(stretched(await play(page, gesture, search, false))).toEqual([]);
    });

    test(`the size of its element, ${name}, a canvas, ${gesture}: the layers have the scale of the canvas`, async ({ page }) => {
      expect(apart(await play(page, gesture, search, true))).toEqual([]);
    });
  }

for (const withCanvas of [false, true])
  test(`a size of its own, ${withCanvas ? "a" : "no"} canvas, a transition: each picture is stretched to the element`, async ({ page }) => {
    const pictures = await play(page, "a transition", "?320x180", withCanvas);
    expect(pictures.filter(({ element: [width, height], layer }) => !same(layer, [width / 320, height / 180]))).toEqual([]);
    if (withCanvas) expect(apart(pictures)).toEqual([]);
  });

test("a canvas that comes after the start, then goes, changes the rule from the next change of size", async ({ page }) => {
  const counts = [stretched(await play(page, "a transition", "", false)).length];
  for (const there of [true, false]) {
    // Back to the first size, at once: the transition starts from there again.
    for (const css of [NARROW, GESTURES["a transition"].css]) await giveCss(page, css);
    await canvas(page, there);
    counts.push(stretched(await record(page, "a transition")).length);
  }
  expect(counts).toEqual([0, expect.any(Number), 0]);
  expect(counts[1]).toBeGreaterThan(0);
});
