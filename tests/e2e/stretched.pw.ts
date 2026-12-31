/** The layers of a game that the page stretches to its element (#101). Real build, real Chromium, the boxes it lays out. */
import { chromium, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ELEMENT, errorsOf, giveCss, open, paintedWith, settle } from "./support/stretched.js";

type Pair = readonly [x: number, y: number];

async function show(page: Page, point: Pair, camera: Pair = [0, 0], zoom = 1): Promise<void> {
  await page.evaluate(([at, from, much]) => window.stretchedLab?.show(at, from, much), [point, camera, zoom] as const);
  await settle(page);
}

/** The box of an element as it is seen, in pixels of the page: its left, its top, its width and its height. */
const boxOf = (page: Page, selector: string): Promise<number[]> =>
  page.locator(selector).evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height].map((side) => Math.round(side * 100) / 100);
  });
const layer = (page: Page, name: string) => boxOf(page, `#game > [data-gwen-layer="renderer:html:${name}"]`);
const BOX = '[data-gwen-slot="box"] button';
/** The box of 16 by 16 whose centre is `centre`, once it is stretched by `ratio`. */
const around = ([x, y]: Pair, [rx, ry]: Pair): number[] => [x - 8 * rx, y - 8 * ry, 16 * rx, 16 * ry];

// The centres are those of the box that `@gwenjs/renderer-canvas` and `@gwenjs/renderer-three` draw (table of #101).
for (const [size, name, point, centre, ratio] of [
  ["?640x360", "the quarter", [-160, -90], [120, 65], [0.5, 0.5]],
  ["?640x360", "the last corner", [312, 172], [356, 196], [0.5, 0.5]],
  ["?320x180", "the quarter", [-80, -45], [200, 110], [2, 2]],
  ["?320x180", "the last corner", [152, 82], [664, 364], [2, 2]],
] as const)
  test(`a game of ${size.slice(1)} in an element ${ratio[0]} time its size: a box at ${name} is where the canvas has it`, async ({ page }) => {
    await open(page, size, ratio[0] === 2 ? "left: 40px; top: 20px; width: 640px; height: 360px" : ELEMENT);
    await show(page, point);
    expect(await boxOf(page, BOX)).toEqual(around(centre, ratio));
  });

test("a zoom of 2, a camera that moved and an element of another ratio: a box is where the canvas has it", async ({ page }) => {
  await open(page, "?640x360", "left: 40px; top: 20px; width: 320px; height: 270px");
  await show(page, [60, 30], [20, 10], 2);
  // (320 + 40 * 2, 180 + 20 * 2) in the game, then a half and three quarters.
  expect(await boxOf(page, BOX)).toEqual([240 - 8, 185 - 12, 16, 24]);
});

test("no layer goes out of the element, and the texts of the screen layers keep their size", async ({ page }) => {
  await open(page, "?640x360");
  const all = [40, 20, 320, 180];
  expect([await layer(page, "world"), await layer(page, "view"), await layer(page, "page")]).toEqual([all, all, all]);
  await page.evaluate(() => window.stretchedLab?.halves());
  await settle(page);
  const [left, right] = [[40, 20, 160, 180], [200, 20, 160, 180]];
  expect([await layer(page, "world"), await layer(page, "view")]).toEqual([left, left]);
  expect([await layer(page, "world-right"), await layer(page, "view-right")]).toEqual([right, right]);
  expect([await boxOf(page, "#text"), await boxOf(page, "#title")]).toEqual([[50, 30, 50, 20], [50, 60, 50, 20]]);
});

test("the layers follow the element on the picture where it changes its size", async ({ page }) => {
  await open(page, "?640x360");
  await show(page, [-160, -90]);
  // Then a border and a padding only: the CSS of the width and of the height is the same one.
  for (const [css, box, all] of [
    ["left: 40px; top: 20px; width: 160px; height: 360px", [80 - 2, 110 - 8, 4, 16], [40, 20, 160, 360]],
    ["left: 40px; top: 20px; width: 160px; height: 360px; padding: 0 40px; border: 5px solid", [105 - 3, 115 - 8, 6, 16], [45, 25, 240, 360]],
  ] as const) {
    expect((await paintedWith(page, css, BOX)).box).toEqual(box);
    expect(await layer(page, "world")).toEqual(all);
  }
});

for (const css of ["", "padding: 10px"])
  test(`a body that writes no height${css && ", with a padding"}: the game has the window, and nothing scales its layers`, async ({ page }) => {
    await open(page, "?body");
    await page.evaluate((rule) => {
      document.body.style.cssText += rule;
      document.body.insertAdjacentHTML("afterbegin", '<p style="margin:0;height:30px">Loading</p>');
    }, css);
    await settle(page);
    const all = [0, 0, 1280, 720];
    expect(await boxOf(page, 'body > [data-gwen-layer="renderer:html:world"]')).toEqual(all);
    expect(await boxOf(page, 'body > [data-gwen-layer="renderer:html:view"]')).toEqual(all);
    await page.setViewportSize({ width: 900, height: 500 });
    await settle(page);
    expect(await boxOf(page, 'body > [data-gwen-layer="renderer:html:world"]')).toEqual([0, 0, 900, 500]);
    expect(await page.evaluate(() => document.body.style.contain)).toBe("");
    expect(await errorsOf(page)).toEqual([]);
  });

// gwen gives the new size in the same picture, or in the next one (gwenjs/gwen#2333). `?late`: always in the next one.
for (const [size, name] of [["", "as gwen does"], ["?late", "in the next picture"]] as const)
  test(`a game that takes the size of its element, ${name}: in each picture, a layer is stretched as much as the game`, async ({ page }) => {
    await open(page, size, "left: 0; top: 0; width: 400px; height: 180px");
    await show(page, [0, 0]);
    const first: number[] = [];
    for (const width of [800, 640, 800, 400]) {
      const { box, stretch } = await paintedWith(page, `left: 0; top: 0; width: ${width}px; height: 180px`, BOX);
      first.push(stretch);
      expect(box).toEqual([width / 2 - 8 * stretch, 90 - 8, 16 * stretch, 16]);
      await settle(page);
      expect(await boxOf(page, BOX)).toEqual([width / 2 - 8, 90 - 8, 16, 16]);
    }
    if (size) expect(first).toEqual([2, 0.8, 1.25, 0.5]);
    expect(await errorsOf(page)).toEqual([]);
  });

test("scroll bars: those of the old layers do not count, those of the page do", async () => {
  // Bars that take a room, as with a mouse on Windows: Playwright hides them.
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const page = await browser.newPage();
    await open(page, "?640x360", "left: 40px; top: 20px; width: 640px; height: 360px; overflow: auto");
    await page.addStyleTag({ content: "#game::-webkit-scrollbar { width: 15px; height: 15px; }" });
    const world = '[data-gwen-layer="renderer:html:world"]';
    expect((await paintedWith(page, `${ELEMENT}; overflow: auto`, world)).box).toEqual([40, 20, 320, 180]);
    await giveCss(page, `${ELEMENT}; overflow: scroll`);
    expect(await layer(page, "world")).toEqual([40, 20, 305, 165]);
  } finally {
    await browser.close();
  }
});

test("the element is measured when it changes its size, and for no picture", async ({ page }) => {
  await open(page, "?640x360");
  const measured = await page.evaluate(async (rule) => {
    const game = document.getElementById("game");
    const measure = window.getComputedStyle;
    let count = 0;
    window.getComputedStyle = (...asked) => {
      if (asked[0] === game) count += 1;
      return measure(...asked);
    };
    const frames = async () => {
      for (let i = 0; i < 10; i += 1) await new Promise(requestAnimationFrame);
      return count;
    };
    const before = await frames();
    game?.setAttribute("style", rule);
    return [before, (await frames()) > 0];
  }, "left: 40px; top: 20px; width: 160px; height: 90px");
  expect(measured).toEqual([0, true]);
});

test("an element with a height of 0, then hidden: this side is not stretched, and it comes back", async ({ page }) => {
  await open(page, "?640x360", "left: 40px; top: 20px; width: 320px; height: 0");
  await show(page, [-160, -90]);
  // The canvas then has the height of the game.
  expect(await layer(page, "world")).toEqual([40, 20, 320, 360]);
  expect(await boxOf(page, BOX)).toEqual([120 - 4, 110 - 8, 8, 16]);
  await giveCss(page, "display: none");
  await giveCss(page, ELEMENT);
  expect(await layer(page, "world")).toEqual([40, 20, 320, 180]);
  expect(await boxOf(page, BOX)).toEqual(around([120, 65], [0.5, 0.5]));
});

for (const [size, css] of [["", "left: 40px; top: 20px; width: 200.6px; height: 150.4px"], ["?320x180", ELEMENT]] as const)
  test(`a game that is not stretched${size && ", with a size of its own"}: nothing scales its layers`, async ({ page }) => {
    await open(page, size, css);
    const [width, height] = size ? [320, 180] : [201, 150];
    const style = await page.locator('#game > [data-gwen-layer="renderer:html:world"]').evaluate((el: HTMLElement) => {
      const { left, top, width: wide, height: high } = el.style;
      return [left, top, wide, high, el.querySelector("div")?.style.transform];
    });
    expect(style).toEqual(["0px", "0px", `${width}px`, `${height}px`, `translate(${width / 2}px, ${height / 2}px) scale(1)`]);
  });

test("a button of a stretched world layer gets the click where it is seen", async ({ page }) => {
  await open(page, "?640x360");
  await show(page, [-160, -90]);
  const clicks = () => page.evaluate(() => window.stretchedLab?.clicks());
  await page.mouse.click(120, 65);
  expect(await clicks()).toBe(1);
  // Where it would be if the page did not stretch it.
  await page.mouse.click(200, 110);
  expect(await clicks()).toBe(1);
});
