/** Chromium: its graphics process is stopped for real, and the browser starts another one. */
import { chromium, test } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { GAME } from "./support/backdrop.js";
import { lossTests } from "./support/backdrop-loss.js";

let browser: Browser;
// Not the browser of the other tests: they would lose theirs.
test.beforeEach(async () => void (browser = await chromium.launch()));
test.afterEach(() => browser.close());

lossTests(
  () => browser.newPage(GAME),
  async (page) => {
    const back = await page.evaluateHandle(() => {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d")?.fillRect(0, 0, 9, 9);
      return { told: new Promise((done) => canvas.addEventListener("contextrestored", done, { once: true })), canvas };
    });
    const session = await browser.newBrowserCDPSession();
    // It never answers.
    session.send("Browser.crashGpuProcess").catch(() => {});
    await back.evaluate(({ told }) => told.then(() => undefined));
  },
);
