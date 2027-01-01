/** What is on the screen after the browser has emptied the canvases of the page (#149). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { add, BLOCK, CLEAR, GREEN, HALVES, pixelsAt, RED, start } from "./backdrop.js";

/** Of the map, then of the picture. Each is alone on its page: the picture does not repeat, so no canvas holds a copy of it. */
const LOOKS = [
  ["a map", { maps: [BLOCK] }, RED],
  ["a picture that does not repeat", { scenery: [{ image: HALVES, pixelated: true }] }, GREEN],
] as const;
/** In the two looks, then out of them. */
const POINTS = [[210, 155], [60, 50]] as const;

/** `lose`: the browser empties every canvas of the page, and can draw again. */
export function lossTests(open: () => Promise<Page>, lose: (page: Page) => Promise<void>): void {
  for (const [name, drawn, colour] of LOOKS)
    test(`${name} is drawn again after two losses, and nothing else is on the screen`, async () => {
      const page = await open();
      await start(page);
      await add(page, drawn);
      const whole = [colour, CLEAR];
      expect(await pixelsAt(page, POINTS)).toEqual(whole);
      for (const loss of [1, 2]) {
        await lose(page);
        await expect.poll(() => pixelsAt(page, POINTS), `after ${loss} losses`).toEqual(whole);
      }
    });
}
