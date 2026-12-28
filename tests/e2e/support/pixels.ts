/** What Chromium paints, read in a screenshot. */
import type { Page } from "@playwright/test";

export const VIEWPORT = { width: 1280, height: 720 };
export type Point = readonly [x: number, y: number];

/** The extent of the pixels of the page that are not white, by region of `side` pixels, from the centre of the screen. */
export async function painted(page: Page, regions: readonly Point[], side = 96) {
  const picture = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ picture: data, regions: list, centre, side }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (context === null) throw new Error("no 2d context");
      context.drawImage(bitmap, 0, 0);
      return list.map(([x, y]) => {
        const [left, top] = [x - side / 2, y - side / 2];
        const { data: rgba } = context.getImageData(left + centre.x, top + centre.y, side, side);
        const at = (px: number, py: number) =>
          rgba.slice(((py - top) * side + (px - left)) * 4, ((py - top) * side + (px - left)) * 4 + 3).join(" ");
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (let py = top; py < top + side; py += 1)
          for (let px = left; px < left + side; px += 1)
            if (at(px, py) !== "255 255 255") {
              [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px + 1), Math.max(y1, py + 1)];
            }
        const box = x0 === Infinity ? "nothing" : `${x1 - x0}x${y1 - y0}@${x0},${y0}`;
        return { box, along: [0, 12, 25].map((step) => at(x + step, y)), corner: at(x + 25, y + 25) };
      });
    },
    { picture, regions, side, centre: { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 } },
  );
}

/** The colour of the pixel whose top left corner is each point, from the centre of the screen. */
export async function colorsAt(page: Page, points: readonly Point[]): Promise<string[]> {
  const found = await painted(page, points);
  return found.map(({ along }) => along[0] ?? "");
}
