/** The game of `fixtures/app-stretched`, in Chromium and in WebKit. */
import path from "node:path";
import type { Page } from "@playwright/test";

export const ELEMENT = "left: 40px; top: 20px; width: 320px; height: 180px";

export const settle = (page: Page, frames = 3) =>
  page.evaluate(async (count) => {
    for (let left = count; left > 0; left -= 1) await new Promise(requestAnimationFrame);
  }, frames);

/** The game, with a size of its own when `size` has one, in an element with this CSS. */
export async function open(page: Page, size: string, css = ELEMENT): Promise<void> {
  // A page that starts its own engine serves the WASM: here, the one of the package.
  const wasm = path.resolve(import.meta.dirname, "../../../node_modules/@gwenjs/core/wasm/light");
  await page.route("**/wasm/light/*", (route) => route.fulfill({ path: path.join(wasm, path.basename(route.request().url())) }));
  await page.goto(`http://127.0.0.1:4191/${size}`);
  await page.waitForFunction(() => window.stretchedLab !== undefined);
  await giveCss(page, css);
}
export async function giveCss(page: Page, css: string): Promise<void> {
  await page.evaluate((rule) => document.getElementById("game")?.setAttribute("style", rule), css);
  await settle(page);
}
