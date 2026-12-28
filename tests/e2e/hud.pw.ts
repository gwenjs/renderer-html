/** What `useHudText` paints, asked by a kit through `#gwen/hud` (#62). Real build, real Chromium. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const VISUAL = "http://127.0.0.1:4187/";
const VIEWPORT = { width: 1280, height: 720 };

const box = async (page: Page, name: string) => {
  const found = await page.locator(`[data-gwen-hud="${name}"]`).boundingBox();
  if (found === null) throw new Error(`${name} has no box`);
  return found;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto(VISUAL);
  await expect(page.locator("[data-gwen-hud]"), "the texts of the kit on the page").toHaveCount(5);
});

test("a kit that writes with #gwen/hud and names no renderer has its texts in the corners, the first on top", async ({
  page,
}) => {
  const [score, lives, time] = [await box(page, "score"), await box(page, "lives"), await box(page, "time")];
  expect([score.x, score.y]).toEqual([16, 12]);
  expect(lives.x).toBe(16);
  expect([time.x + time.width, time.y]).toEqual([VIEWPORT.width - 16, 12]);
  // The text never set and the emptied one, made between these two, take no place.
  expect(lives.y).toBe(score.y + score.height);
});

test("a text is shown as it is written: its spaces, its lines, and no other line", async ({ page }) => {
  const [score, lives] = [await box(page, "score"), await box(page, "lives")];
  expect(lives.height).toBe(2 * score.height);
  // The width of the letters: `SCORE   12` has 10 characters of one width, `LIVES 3` has 7.
  const [ten, seven] = await page.evaluate(() =>
    ["score", "lives"].map((name) => {
      const range = document.createRange();
      const text = document.querySelector(`[data-gwen-hud="${name}"]`);
      if (text !== null) range.selectNodeContents(text);
      return range.getBoundingClientRect().width;
    }),
  );
  expect(ten / seven).toBeCloseTo(10 / 7, 2);
  await page.setViewportSize({ width: 60, height: 400 });
  expect((await box(page, "score")).height).toBe(score.height);
});

for (const [background, far] of [
  ["#000", "light"],
  ["#fff", "dark"],
] as const)
  test(`a text can be read on ${background}`, async ({ page }) => {
    await page.addStyleTag({ content: `body { background: ${background} !important }` });
    const clip = await box(page, "score");
    const picture = (await page.screenshot({ clip })).toString("base64");
    const share = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (context === null) throw new Error("no 2d context");
      context.drawImage(bitmap, 0, 0);
      const { data: rgba } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let [light, dark] = [0, 0];
      for (let at = 0; at < rgba.length; at += 4) {
        const sum = rgba[at] + rgba[at + 1] + rgba[at + 2];
        if (sum > 3 * 200) light += 1;
        if (sum < 3 * 55) dark += 1;
      }
      return { light: light / (rgba.length / 4), dark: dark / (rgba.length / 4), corner: rgba[0] };
    }, picture);
    expect(share.corner, "the background of the page").toBe(background === "#000" ? 0 : 255);
    expect(share[far]).toBeGreaterThan(0.05);
  });

test("one simple rule of the game wins, before or after the sheet of the renderer", async ({ page }) => {
  const color = (where: "head" | "end") =>
    page.evaluate((place) => {
      const sheet = document.createElement("style");
      sheet.textContent = '[data-gwen-hud="score"] { color: red }';
      if (place === "head") document.head.prepend(sheet);
      else document.documentElement.append(sheet);
      const texts = [...document.querySelectorAll('[data-gwen-hud="score"], [data-gwen-hud="lives"]')];
      const colors = texts.map((el) => getComputedStyle(el).color);
      sheet.remove();
      return colors;
    }, where);
  const RED_THEN_WHITE = ["rgb(255, 0, 0)", "rgb(255, 255, 255)"];
  expect([await color("head"), await color("end")]).toEqual([RED_THEN_WHITE, RED_THEN_WHITE]);
});

test("a click on a text reaches the game under it", async ({ page }) => {
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.style.cssText = "position:fixed;left:0;top:0;width:300px;height:100px;z-index:1;opacity:0";
    button.addEventListener("click", () => (document.title = "clicked"));
    document.body.append(button);
  });
  const { x, y, width, height } = await box(page, "score");
  await page.mouse.click(x + width / 2, y + height / 2);
  expect(await page.title()).toBe("clicked");
});
