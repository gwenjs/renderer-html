/** The game of `fixtures/app-stretched`, in Chromium and in WebKit. */
import path from "node:path";
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    pageErrors?: string[];
    endPictures?: () => Picture[];
  }
}

export const ELEMENT = "left: 40px; top: 20px; width: 320px; height: 180px";

export const settle = (page: Page, frames = 3) =>
  page.evaluate(async (count) => {
    for (let left = count; left > 0; left -= 1) await new Promise(requestAnimationFrame);
  }, frames);

/** The errors that the page tells on `window`, from its start: "ResizeObserver loop" too, which is no error of a script. */
export const errorsOf = (page: Page) => page.evaluate(() => window.pageErrors);

/** The game, with a size of its own when `size` has one, in an element with this CSS. */
export async function open(page: Page, size: string, css = ELEMENT): Promise<void> {
  // A page that starts its own engine serves the WASM: here, the one of the package.
  const wasm = path.resolve(import.meta.dirname, "../../../node_modules/@gwenjs/core/wasm/light");
  await page.route("**/wasm/light/*", (route) => route.fulfill({ path: path.join(wasm, path.basename(route.request().url())) }));
  await page.addInitScript(() => {
    const errors: string[] = [];
    window.pageErrors = errors;
    window.addEventListener("error", ({ message }) => errors.push(message));
  });
  await page.goto(`http://127.0.0.1:4191/${size}`);
  await page.waitForFunction(() => window.stretchedLab !== undefined);
  await giveCss(page, css);
}
/**
 * Gives the element this CSS, then reads in the very same picture, as the browser paints it: the box `selector`, and how
 * much the page stretches the width of the game.
 */
export const paintedWith = (page: Page, css: string, selector: string) =>
  page.evaluate(async ([rule, inner]) => {
    const game = document.getElementById("game");
    await new Promise(requestAnimationFrame);
    game?.setAttribute("style", rule);
    // A task that the frame starts runs once the browser has laid it out.
    await new Promise((done) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = done;
      channel.port2.postMessage(0);
    });
    const { x, y, width, height } = game?.querySelector(inner)?.getBoundingClientRect() ?? new DOMRect();
    const round = (value: number) => Math.round(value * 1000) / 1000;
    return { box: [x, y, width, height].map(round), stretch: round((game?.clientWidth ?? 0) / (window.stretchedLab?.width() ?? 0)) };
  }, [css, selector] as const);

type Sides = readonly [width: number, height: number];

/** A picture, once the browser has laid it out: the size of the element, and the scales of the box and of the canvas. */
export interface Picture {
  element: Sides;
  layer: Sides;
  /** `undefined`: no canvas. */
  canvas: Sides | undefined;
}

/**
 * Each picture while `gesture` runs, from the first one with a new size. The browser tells the page of a size before it
 * paints it. A read that comes earlier, once the window or the CSS changed, is no picture: it is left out.
 */
export async function picturesOf(page: Page, gesture: () => Promise<unknown>): Promise<Picture[]> {
  await page.evaluate(() => {
    const game = document.getElementById("game");
    const box = game?.querySelector('[data-gwen-slot="box"] button');
    if (!game || !box) throw new Error("no game in the page");
    const canvas = game.querySelector("canvas");
    /** How much larger than `width` by `height` the page shows `el`. */
    const scales = (el: Element, width: number, height: number): Sides => {
      const shown = el.getBoundingClientRect();
      return [Math.round((shown.width / width) * 1000) / 1000, Math.round((shown.height / height) * 1000) / 1000];
    };
    const pictures: Picture[] = [];
    const size = () => `${game.clientWidth} by ${game.clientHeight}`;
    const before = size();
    let told = before;
    const observer = new ResizeObserver(() => (told = size()));
    observer.observe(game);
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      if (size() !== told || (told === before && !pictures.length)) return;
      pictures.push({
        element: [game.clientWidth, game.clientHeight],
        layer: scales(box, 16, 16),
        canvas: canvas ? scales(canvas, canvas.width / devicePixelRatio, canvas.height / devicePixelRatio) : undefined,
      });
    };
    let frame = 0;
    const next = () => {
      channel.port2.postMessage(0);
      frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    window.endPictures = () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      channel.port1.close();
      return pictures;
    };
  });
  await gesture();
  await settle(page);
  return page.evaluate(() => window.endPictures?.() ?? []);
}

export async function giveCss(page: Page, css: string): Promise<void> {
  await page.evaluate((rule) => document.getElementById("game")?.setAttribute("style", rule), css);
  await settle(page);
}
