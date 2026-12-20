/** Game UI under a modal pause scene (#37). Real build, real Chromium, real mouse and keyboard. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");

/** Open (`pause`) or close (`back`) the modal through the scene navigator of the page's engine. */
async function navigate(page: Page, to: "pause" | "back"): Promise<void> {
  const ok = await page.evaluate(async (step) => {
    const result = await (step === "pause" ? window.shopLab?.pause() : window.shopLab?.back());
    return result?.ok ?? false;
  }, to);
  expect(ok, to).toBe(true);
}

const inertNodes = (page: Page): Promise<number> => page.locator("[inert]").count();
const shopClicks = (page: Page): Promise<number> => page.evaluate(() => window.shopClicks ?? -1);

/** A real mouse click at the centre of the shop button's box, whatever is on top of it. */
async function clickWhereShopIs(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
): Promise<void> {
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Press Tab `n` times and collect the id of the focused element after each press. */
async function tabOrder(page: Page, n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i += 1) {
    await page.keyboard.press("Tab");
    ids.push(await page.evaluate(() => document.activeElement?.id ?? ""));
  }
  return ids;
}

test("under a modal: 3 inert nodes, 0 click through, Enter and Tab never reach the game button; back() restores it", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // The built page keeps a stray `/@gwenjs/gwen-entry` tag that answers 404; the game runs from its bundle.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      problems.push(message.text());
    }
  });
  await page.goto("/");
  const button = page.locator("#game-btn");
  await expect(button).toBeVisible({ timeout: 15_000 });
  const box = await button.boundingBox();
  if (box === null) throw new Error("#game-btn has no box");

  await clickWhereShopIs(page, box);
  const open = { inert: await inertNodes(page), clicks: await shopClicks(page) };

  await button.focus();
  await navigate(page, "pause");
  await page.keyboard.press("Enter");
  const enter = await shopClicks(page);
  await clickWhereShopIs(page, box);
  const covered = {
    inert: await inertNodes(page),
    clicks: (await shopClicks(page)) - enter,
    enter: enter - 1,
  };
  // Focusable nodes on the page: #game-btn and #resume. One press more than that wraps the order once.
  const tabs = await tabOrder(page, 3);

  await navigate(page, "back");
  await clickWhereShopIs(page, box);
  const closed = { inert: await inertNodes(page), clicks: (await shopClicks(page)) - enter };

  expect({ open, covered, tabsReachGameButton: tabs.includes("game-btn"), closed }).toEqual({
    open: { inert: 0, clicks: 1 },
    covered: { inert: 3, clicks: 0, enter: 0 },
    tabsReachGameButton: false,
    closed: { inert: 0, clicks: 1 },
  });
  expect(tabs).toContain("resume");
  expect(problems).toEqual([]);
});

test("sceneStack off: the bundle of a game with no overlay holds no inert and no aria-hidden string", () => {
  const count = (fixture: string): { inert: number; ariaHidden: number } => {
    const out = mkdtempSync(path.join(tmpdir(), `renderer-html-${fixture}-`));
    try {
      execFileSync(process.execPath, ["scripts/e2e-fixture.mjs", "build", fixture, out], {
        cwd: root,
      });
      const dir = path.join(out, "assets");
      const code = readdirSync(dir)
        .filter((file) => file.endsWith(".js"))
        .map((file) => readFileSync(path.join(dir, file), "utf8"))
        .join("\n");
      return {
        inert: code.split("inert").length - 1,
        ariaHidden: code.split("aria-hidden").length - 1,
      };
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  };
  // The same measure on the game with a modal finds the strings: the grep reads real code.
  expect({ off: count("app-no-overlay"), on: count("app-shop") }).toEqual({
    off: { inert: 0, ariaHidden: 0 },
    on: { inert: 2, ariaHidden: 2 },
  });
});
