/**
 * A camera that turns (#140), in a built game. The reference is a 2D canvas with the same shapes, by the matrices that
 * gwen gives to renderer-canvas.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { SHAPES } from "../../../fixtures/app-turn/src/shapes.js";

type Name = keyof typeof SHAPES;
const ALONE = ["look", "followed", "placed", "far"] as const;
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** For each shape, its pixels on the screen, and how many are more than one pixel away from it on the other picture. */
async function compare(page: Page, names: readonly Name[]) {
  const screen = (await page.screenshot()).toString("base64");
  const colors = names.map((name) => [name, SHAPES[name].color] as const);
  return page.evaluate(
    async ({ screen: data, colors: asked }) => {
      const read = async (url: string) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const { naturalWidth: width, naturalHeight: height } = image;
        const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
        if (context === null) throw new Error("no 2d context");
        context.drawImage(image, 0, 0);
        return { width, height, pixels: context.getImageData(0, 0, width, height).data };
      };
      const lab = window.turnLab;
      if (lab === undefined) throw new Error("no lab");
      const [shown, wanted] = [await read(`data:image/png;base64,${data}`), await read(lab.reference())];
      const { width, height } = shown;
      if (width !== wanted.width || height !== wanted.height) throw new Error("two pictures of one size");
      const result: Record<string, { seen: boolean; away: number; middle: [x: number, y: number] }> = {};
      for (const [name, color] of asked) {
        const rgb = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
        const has = ({ pixels }: typeof shown, at: number): boolean =>
          rgb.every((part, i) => Math.abs((pixels[at * 4 + i] ?? 0) - part) < 64);
        const near = (picture: typeof shown, at: number): boolean =>
          [-width, 0, width].some((row) => [-1, 0, 1].some((column) => has(picture, at + row + column)));
        let [count, away, x, y] = [0, 0, 0, 0];
        for (let at = 0; at < width * height; at += 1) {
          const here = has(shown, at);
          if (here) {
            count += 1;
            x += (at % width) + 0.5;
            y += Math.floor(at / width) + 0.5;
          }
          if ((here && !near(wanted, at)) || (has(wanted, at) && !near(shown, at))) away += 1;
        }
        result[name] = { seen: count > 200, away, middle: [x / count / devicePixelRatio, y / count / devicePixelRatio] };
      }
      return result;
    },
    { screen, colors },
  );
}

/** The shapes that are not there, or not at their place. The camera is drawn at most one step late: it asks again. */
const expectPlaces = (page: Page, names: readonly Name[]) =>
  expect
    .poll(async () =>
      Object.entries(await compare(page, names))
        .filter(([, { seen, away }]) => !seen || away > 0)
        .map(([name, { seen, away }]) => `${name}: ${seen ? `${away} pixels away` : "not seen"}`),
    )
    .toEqual([]);

export function cameraTurnTests(): void {
  for (const density of [1, 2]) {
    test.describe(`at a density of ${density}`, () => {
      test.use({ viewport: { width: 480, height: 360 }, deviceScaleFactor: density });

      test.beforeEach(async ({ page }) => {
        await page.goto("http://127.0.0.1:4192/");
        await expect.poll(() => page.evaluate(() => window.turnLab !== undefined), "the game runs").toBe(true);
      });

      for (const zoom of [1, 1.5])
        for (const degrees of [0, 30, 90, -50])
          test(`at ${degrees} degrees and a zoom of ${zoom}, each shape is where a canvas draws it`, async ({ page }) => {
            const camera = { x: 12, y: -7, zoom, angle: rad(degrees) };
            await page.evaluate((to) => window.turnLab?.film(to), camera);
            await expectPlaces(page, ALONE);
          });

      test("screenToWorld gives the place of the actor for the middle of its look", async ({ page }) => {
        await page.evaluate((angle) => window.turnLab?.film({ x: 12, y: -7, zoom: 1.5, angle }), rad(30));
        const [x, y] = SHAPES.look.at;
        const away = async (): Promise<number> => {
          const { look } = await compare(page, ["look"]);
          const found = await page.evaluate((to) => to && window.turnLab?.worldAt(...to), look?.middle);
          return found ? Math.hypot(found[0] - x, found[1] - y) : Number.NaN;
        };
        await expect.poll(away).toBeLessThan(0.5);
      });

      test("two viewports turn each by their own angle, and nothing leaves its viewport", async ({ page }) => {
        await page.evaluate(
          ([one, other]) =>
            window.turnLab?.film({ x: 40, y: 0, zoom: 1, angle: one }, { x: 0, y: 5, zoom: 1.5, angle: other }),
          [rad(30), rad(-50)] as const,
        );
        await expectPlaces(page, ["look", "placed", "right"]);
      });

      test("a screen layer does not turn", async ({ page }) => {
        await page.evaluate((angle) => window.turnLab?.film({ x: 12, y: -7, zoom: 1.5, angle }), rad(30));
        await expectPlaces(page, ["look"]);
        const box = await page.locator('[data-gwen-slot="still"] > div').boundingBox();
        expect(box).toEqual({ x: 4, y: 6, width: 20, height: 10 });
      });

      test("a label turned by the drawn turn of the camera is straight", async ({ page }) => {
        await page.evaluate((angle) => window.turnLab?.film({ x: 12, y: -7, zoom: 1, angle }), rad(30));
        await expectPlaces(page, ["look"]);
        const box = await page.locator("#straight").boundingBox();
        expect(box?.width).toBeCloseTo(20, 2);
        expect(box?.height).toBeCloseTo(10, 2);
      });
    });
  }
}
