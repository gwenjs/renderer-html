/**
 * What Chromium paints, read in a screenshot.
 *
 * Each screen is read in a canvas with `willReadFrequently`: in the memory of the processor. In the one of the graphics
 * card, the virtual card of the macOS machine of the CI does not follow: it stops, and the whole machine waits.
 */
import type { Page } from "@playwright/test";

export const VIEWPORT = { width: 1280, height: 720 };
export type Point = readonly [x: number, y: number];

/** The extent of the pixels of the page that are not white, by region of `side` pixels, from the centre of the screen. */
export async function painted(page: Page, regions: readonly Point[], side = 96) {
  const picture = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ picture: data, regions: list, centre, side }) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true });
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

/** Every picture that Chromium paints from now on. `stop` gives, for each one in turn, its colours at `points`. */
export async function film(page: Page, points: readonly Point[]) {
  const session = await page.context().newCDPSession(page);
  const frames: string[] = [];
  let filming = (): void => {};
  const started = new Promise<void>((done) => (filming = done));
  session.on("Page.screencastFrame", ({ data, sessionId }) => {
    frames.push(data);
    filming();
    void session.send("Page.screencastFrameAck", { sessionId });
  });
  await session.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  // What the caller does next is in the film, with the picture before it.
  await started;
  return async function stop(): Promise<string[][]> {
    await session.send("Page.stopScreencast");
    return page.evaluate(
      async ({ frames: all, points: list }) => {
        const seen: string[][] = [];
        for (const data of all) {
          const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true });
          context?.drawImage(bitmap, 0, 0);
          const [x0, y0] = [bitmap.width / 2, bitmap.height / 2];
          seen.push(
            list.map(([x, y]) =>
              [...(context?.getImageData(x0 + x, y0 + y, 1, 1).data.slice(0, 3) ?? [])]
                .map((part) => (part > 127 ? 255 : 0))
                .join(" "),
            ),
          );
        }
        return seen;
      },
      { frames, points },
    );
  };
}

/** The screen, to compare with `apart`. */
export const shot = async (page: Page): Promise<string> => (await page.screenshot()).toString("base64");

/**
 * How far two screens are: the largest difference of one colour of one pixel, of 255, and the pixels that differ.
 * `parts`: 3 for the red, the green and the blue, 2 for the first two. `tint`: `other` is first multiplied by it.
 */
export function apart(
  page: Page,
  one: string,
  other: string,
  parts: 2 | 3 = 3,
  tint = "#ffffff",
): Promise<{ max: number; pixels: number }> {
  return page.evaluate(
    async ({ screens, first, by }) => {
      const read = async (data: string) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true });
        if (context === null) throw new Error("no 2d context");
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      const [a, b] = await Promise.all(screens.map(read));
      if (a === undefined || b === undefined || a.length !== b.length) throw new Error("two screens of one size");
      let [max, pixels] = [0, 0];
      for (let at = 0; at < a.length; at += 4) {
        let far = 0;
        for (let part = 0; part < first; part += 1)
          far = Math.max(far, Math.abs((a[at + part] ?? 0) - Math.round((b[at + part] ?? 0) * (by[part] ?? 1))));
        max = Math.max(max, far);
        if (far > 0) pixels += 1;
      }
      return { max, pixels };
    },
    { screens: [one, other], first: parts, by: [1, 3, 5].map((at) => Number.parseInt(tint.slice(at, at + 2), 16) / 255) },
  );
}
