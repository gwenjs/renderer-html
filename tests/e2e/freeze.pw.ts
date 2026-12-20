/** `freezeCoveredUi` (#39): the animations under a freezing modal. Real build, real Chromium. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");
const FREEZE = "http://127.0.0.1:4183/";

async function navigate(page: Page, to: "pause" | "options" | "back"): Promise<void> {
  const ok = await page.evaluate(async (step) => {
    const lab = window.freezeLab;
    const result = await (step === "pause"
      ? lab?.pause()
      : step === "options"
        ? lab?.options()
        : lab?.back());
    return result?.ok ?? false;
  }, to);
  expect(ok, to).toBe(true);
}

/** `currentTime` of the CSS animation of `#badge` and of the Web Animation of `#spark`, in ms. */
function times(page: Page): Promise<{ badge: number; spark: number }> {
  return page.evaluate(() => {
    const of = (id: string): number => {
      const found = document
        .getAnimations()
        .find(
          (animation) =>
            animation.effect instanceof KeyframeEffect &&
            animation.effect.target instanceof Element &&
            animation.effect.target.id === id,
        );
      const time = found?.currentTime;
      return typeof time === "number" ? time : -1;
    };
    return { badge: of("badge"), spark: of("spark") };
  });
}

/** Wait until no animation has a pending play or pause: a pause takes effect on the next frame. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((animation) => animation.ready));
  });
}

/** How far each animation moved while `wait` ms of real time passed. */
async function advance(page: Page, wait: number): Promise<{ badge: number; spark: number }> {
  const start = await times(page);
  await page.waitForTimeout(wait);
  const end = await times(page);
  return { badge: end.badge - start.badge, spark: end.spark - start.spark };
}

const frozenRoots = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll(".gwen-html-frozen")].map(
      (el) => el.getAttribute("data-gwen-layer") ?? "",
    ),
  );

test("a covered CSS animation and Web Animation advance 0 ms under a freezing modal, +500 ms under a plain one, and resume where they stopped", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(FREEZE);
  await expect(page.locator("#badge")).toBeVisible({ timeout: 15_000 });

  await navigate(page, "options");
  const plain = await advance(page, 500);
  await navigate(page, "back");

  const cycles: unknown[] = [];
  // Happy scenario: the player pauses for 2 s, then for 0.5 s on a second pause.
  for (const wait of [2000, 500]) {
    await navigate(page, "pause");
    await settle(page);
    const roots = await frozenRoots(page);
    const atOpen = await times(page);
    const under = await advance(page, wait);
    await navigate(page, "back");
    const atClose = await times(page);
    const after = await advance(page, 300);
    cycles.push({
      roots,
      under,
      // Resumed from where it stopped: not restarted at 0, not jumped by the pause.
      resumedNearOpen:
        atClose.badge - atOpen.badge < 100 &&
        atClose.badge >= atOpen.badge &&
        atClose.spark - atOpen.spark < 100 &&
        atClose.spark >= atOpen.spark,
      advancesAfter: after.badge > 200 && after.spark > 200,
      rootsAfter: await frozenRoots(page),
    });
  }

  expect({ plainMoved: plain.badge > 400 && plain.spark > 400 }).toEqual({ plainMoved: true });
  const cycle = {
    roots: ["renderer:html:hud"],
    under: { badge: 0, spark: 0 },
    resumedNearOpen: true,
    advancesAfter: true,
    rootsAfter: [],
  };
  expect(cycles).toEqual([cycle, cycle]);
  expect(problems).toEqual([]);
});

test("htmlFreezeCovered off: the bundle of a game that never sets freezeCoveredUi holds 0 byte of the freeze", () => {
  const count = (fixture: string): number => {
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
      // The class and the Web Animations call of the freeze. `freezeCoveredUi` itself is game data.
      return ["gwen-html-frozen", "getAnimations"]
        .map((word) => code.split(word).length - 1)
        .reduce((sum, n) => sum + n, 0);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  };
  // app-shop has a modal and no freezeCoveredUi. app-freeze sets it on a scene, app-no-overlay
  // in gwen.config.ts: the same measure finds the strings there.
  const found = {
    off: count("app-shop"),
    scene: count("app-freeze") > 0,
    config: count("app-no-overlay") > 0,
  };
  expect(found).toEqual({ off: 0, scene: true, config: true });
});
