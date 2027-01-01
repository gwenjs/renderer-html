/** The maps and the scenery in WebKit, after a loss that is made by hand. */
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { GAME } from "./support/backdrop.js";
import { lossTests } from "./support/backdrop-loss.js";
import { loseCanvases, noteCanvases } from "./support/loss.js";

// The Safari of Playwright has two pixels for one.
test.use({ ...GAME, deviceScaleFactor: 1 });
let page: Page;
test.beforeEach(async ({ page: own }) => {
  page = own;
  await noteCanvases(page);
});

lossTests(async () => page, loseCanvases);
