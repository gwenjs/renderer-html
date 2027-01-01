/**
 * The pictures of `#gwen/visual` in two viewports (#142), in Chromium and in WebKit, in a built game. Where each look is
 * in each viewport is in `camera-turn.ts`.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { apart, shot } from "./pixels.js";
import { BIG, open, ORANGE, settle, SOLID, spawn, TURN } from "./tints.js";

const camera = (page: Page, zoom: number, rotation: number, viewport: string): Promise<void> =>
  page.evaluate(([much, turn, id]) => globalThis.__images?.camera(much, turn, id), [zoom, rotation, viewport] as const);
const cut = (page: Page, two: boolean): Promise<void> => page.evaluate((into) => globalThis.__images?.cut(into), two);

export function looksViewportsTests(): void {
  test.describe("the pictures in two viewports", () => {
    test.beforeEach(({ page, baseURL }) => open(page, baseURL));

    for (const [name, look] of Object.entries({ plain: BIG, tinted: { ...BIG, tint: ORANGE } } as const))
      test(`a ${name} picture is drawn in each of them as in one viewport`, async ({ page }) => {
        // Chromium samples a picture another way from one place of the screen to another: the two are at the same places.
        await camera(page, 2, 0, "main");
        const both = [await spawn(page, look, [-160, 0], "left"), await spawn(page, look, [160, 0], "right")];
        // A file that WebKit makes of a tint comes after 10 frames.
        await settle(page, 60);
        const wanted = await shot(page);
        for (const end of both) await end.evaluate((stop) => stop?.());
        await camera(page, 2, 0, "right");
        await cut(page, true);
        await settle(page);
        const empty = await shot(page);
        await spawn(page, look);
        await settle(page, 60);
        expect((await apart(page, empty, wanted)).pixels).toBeGreaterThan(10_000);
        expect(await apart(page, await shot(page), wanted)).toEqual({ max: 0, pixels: 0 });
      });

    test("a file is loaded, decoded and tinted once, whatever the number of viewports", async ({ page }) => {
      const asked: string[] = [];
      page.on("request", (request) => {
        const { protocol, pathname } = new URL(request.url());
        // WebKit tells its `blob:` files too: `made` counts them.
        if (protocol !== "blob:") asked.push(pathname);
      });
      await page.evaluate(() => {
        const counts = { decoded: 0, made: 0 };
        const { decode } = HTMLImageElement.prototype;
        HTMLImageElement.prototype.decode = function count() {
          counts.decoded += 1;
          return decode.call(this);
        };
        const make = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (from) => {
          counts.made += 1;
          return make(from);
        };
        Object.assign(globalThis, { __counts: counts });
      });
      const read = async () => {
        await settle(page, 60);
        return page.evaluate(() => JSON.stringify(Reflect.get(globalThis, "__counts")));
      };
      const image = { kind: "image", key: "new", url: `${SOLID.image.url}?new` } as const;
      await page.route("**/solid.png?new", (route) => route.fallback({ url: new URL(SOLID.image.url, page.url()).href }));
      await spawn(page, { ...BIG, w: 9, image, tint: ORANGE });
      const one = await read();
      expect(asked).toEqual([SOLID.image.url]);
      await cut(page, true);
      expect(await read()).toBe(one);
      await spawn(page, { ...BIG, w: 9, image, tint: ORANGE }, [30, 0], "other", TURN);
      expect(await read()).toBe(one);
      expect(asked).toEqual([SOLID.image.url]);
      expect(await page.locator('[data-gwen-layer$="gwen:visual:right"] [data-gwen-slot]').count()).toBe(2);
    });
  });
}
