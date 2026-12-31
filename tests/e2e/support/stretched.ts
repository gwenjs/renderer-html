/** The game of `fixtures/app-stretched`, in Chromium and in WebKit. */
import path from "node:path";
import type { Page } from "@playwright/test";

declare global {
  interface Window {
    pageErrors?: string[];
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

export async function giveCss(page: Page, css: string): Promise<void> {
  await page.evaluate((rule) => document.getElementById("game")?.setAttribute("style", rule), css);
  await settle(page);
}
