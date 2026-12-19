/** UI of a sleeping keepAlive scene (#38). Real build, real Chromium, real mouse. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");
const TOWN = "http://127.0.0.1:4182/";

/** Push the House over the Town, or go `back` to the Town, through the page's scene navigator. */
async function navigate(page: Page, to: "house" | "back"): Promise<void> {
  const ok = await page.evaluate(async (step) => {
    const result = await (step === "house" ? window.townLab?.house() : window.townLab?.back());
    return result?.ok ?? false;
  }, to);
  expect(ok, to).toBe(true);
}

const townClicks = (page: Page): Promise<number> => page.evaluate(() => window.townClicks ?? -1);

test("Town asleep under the House: a real click on the shop button's place does nothing; back() shows the same button and it works", async ({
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
  await page.goto(TOWN);
  const shop = page.locator("#town-shop");
  await expect(shop).toBeVisible({ timeout: 15_000 });
  const box = await shop.boundingBox();
  if (box === null) throw new Error("#town-shop has no box");
  const click = (): Promise<void> =>
    page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await shop.evaluate((el) => el.setAttribute("data-first", ""));

  await click();
  const awake = { visible: await shop.isVisible(), clicks: await townClicks(page) };
  await navigate(page, "house");
  await expect(page.locator("#house")).toBeVisible();
  await click();
  const asleep = { visible: await shop.isVisible(), clicks: (await townClicks(page)) - 1 };
  await navigate(page, "back");
  await click();
  const back = {
    visible: await shop.isVisible(),
    clicks: (await townClicks(page)) - 1,
    sameNode: await page.locator("#town-shop[data-first]").count(),
  };

  expect({ awake, asleep, back }).toEqual({
    awake: { visible: true, clicks: 1 },
    asleep: { visible: false, clicks: 0 },
    back: { visible: true, clicks: 1, sameNode: 1 },
  });
  expect(problems).toEqual([]);
});

test("sceneKeepAlive off: the bundle of a game with no kept scene holds no hidden write of this package", () => {
  const writes = (fixture: string): number => {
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
      return code.match(/Attribute\(["'`]hidden["'`]/g)?.length ?? 0;
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  };
  // app-shop has a modal overlay (scene-block.ts ships) and no kept scene. app-town has a kept
  // scene: the same grep finds the writes, so it reads real code.
  expect({ off: writes("app-shop"), on: writes("app-town") }).toEqual({ off: 0, on: 3 });
});
