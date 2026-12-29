/** A followed element is never drawn away from its actor (#56). Real build, real Chromium, frame by frame. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type {} from "../../fixtures/app-hold/src/plugins/lab.js";
import { ownTheClock } from "./support/clock.js";
import { colorsAt } from "./support/pixels.js";
import type { Point } from "./support/pixels.js";

const FOLLOW = "http://127.0.0.1:4184/";
const VIEWPORT = { width: 1280, height: 720 };

/** What each display frame paints: the box of every drawn shot, as an offset from the screen centre. */
async function paintedFrames(
  page: Page,
  hz: number,
  frames: number,
  wasmDelayMs = 0,
): Promise<string[][]> {
  await ownTheClock(page);
  if (wasmDelayMs > 0) {
    await page.route("**/*.wasm", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, wasmDelayMs));
      await route.continue();
    });
  }
  await page.setViewportSize(VIEWPORT);
  await page.goto(FOLLOW);
  // The default polling is the page's `requestAnimationFrame`, which `ownTheClock` replaced: poll on a timer.
  await page.waitForFunction(() => (window.__pending?.() ?? 0) > 0, null, {
    polling: 50,
    timeout: 15_000,
  });
  return page.evaluate(
    async ({ hz: rate, frames: count, centre }) => {
      const rows: string[][] = [];
      for (let frame = 0; frame < count; frame += 1) {
        await window.__frame?.(1000 / rate);
        rows.push(
          [...document.querySelectorAll<HTMLElement>("[data-shot]")]
            .filter((element) => element.checkVisibility({ visibilityProperty: true }))
            .map((element) => {
              const box = element.getBoundingClientRect();
              return `${element.dataset.shot}@${Math.round(box.x - centre.x)},${Math.round(box.y - centre.y)}`;
            }),
        );
      }
      return rows;
    },
    { hz, frames, centre: { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 } },
  );
}

/** The drawn shots that are not on their line (y 200 for a bullet, -200 for a pooled actor). */
function away(rows: string[][]): string[] {
  return rows.flatMap((row, frame) =>
    row
      .filter((shot) => !/^bullet@-?\d+,200$/.test(shot) && !/^pooled@-?\d+,-200$/.test(shot))
      .map((shot) => `frame ${frame}: ${shot}`),
  );
}

for (const hz of [60, 144]) {
  test(`at ${hz} Hz no frame draws a spawned bullet or a first-life pooled actor away from its place`, async ({
    page,
  }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    const rows = await paintedFrames(page, hz, Math.ceil(hz * 1.5));
    // The two kinds were drawn at their place: the check below is not about an empty page.
    const seen = new Set(rows.flat().map((shot) => shot.split("@")[0]));
    expect([...seen].sort()).toEqual(["bullet", "pooled"]);
    expect(away(rows)).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test("a slow start (the .wasm answers 700 ms late) still draws the bullet at its place", async ({
  page,
}) => {
  const rows = await paintedFrames(page, 60, 90, 700);
  expect(rows.flat().length).toBeGreaterThan(0);
  expect(away(rows)).toEqual([]);
});

test("the element of a turned and scaled actor is turned and scaled about the actor, under a parent too", async ({
  page,
}) => {
  await ownTheClock(page);
  await page.setViewportSize(VIEWPORT);
  await page.goto(FOLLOW);
  await page.waitForFunction(() => (window.__pending?.() ?? 0) > 0, null, { polling: 50 });
  const boxes = await page.evaluate(
    async (centre) => {
      for (let frame = 0; frame < 10; frame += 1) await window.__frame?.(1000 / 60);
      return [...document.querySelectorAll<HTMLElement>("[data-bar]")].map((bar) => {
        const { x, y, width, height } = bar.getBoundingClientRect();
        const at = [x + width / 2 - centre.x, y + height / 2 - centre.y].map(Math.round);
        return `${bar.dataset.bar} ${Math.round(width)}x${Math.round(height)}@${at.join(",")}`;
      });
    },
    { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 },
  );
  // The bar is 40 x 10: twice as long, then turned by 90 degrees. The child is 60 units along its parent.
  // The corner of the bar in the flow is on its actor, at (-100, -100): it hangs from there.
  expect(boxes).toEqual(["turned 10x80@-200,0", "child 10x80@-200,120", "flow 10x80@-105,-60"]);
});

test("under a mirrored parent, an element is painted mirrored, not upside down", async ({ page }) => {
  await ownTheClock(page);
  await page.setViewportSize(VIEWPORT);
  await page.goto(FOLLOW);
  await page.waitForFunction(() => (window.__pending?.() ?? 0) > 0, null, { polling: 50 });
  await page.evaluate(async () => {
    for (let frame = 0; frame < 10; frame += 1) await window.__frame?.(1000 / 60);
  });
  /** The colours of a flag that hangs to the left of its actor: near its top right corner, its far end, and above it. */
  const flag = (x: number, y: number) => colorsAt(page, [[x - 5, y + 5], [x - 5, y + 15], [x - 35, y + 15], [x - 5, y - 5], [x + 5, y + 5]]);
  const mirrored = ["255 0 0", "0 0 255", "0 0 255", "255 255 255", "255 255 255"];
  expect(await flag(-400, 150)).toEqual(mirrored);
  // 100 units along its mirrored parent, so to its left.
  expect(await flag(-500, 160)).toEqual(mirrored);
});

test("at 144 pictures a second, a flag that turns round and the one it carries are painted whole, on one side or the other", async ({
  page,
}) => {
  await ownTheClock(page);
  await page.setViewportSize(VIEWPORT);
  await page.goto(FOLLOW);
  await page.waitForFunction(() => (window.__pending?.() ?? 0) > 0, null, { polling: 50 });
  // In the red square then in the far end of the flag at (0, 280) and of the one it carries, on the right, then on the left.
  const right: Point[] = [[8, 285], [35, 295], [68, 295], [95, 305]];
  const points: Point[] = [...right, ...right.map(([x, y]): Point => [-x - 1, y])];
  const [flags, nothing] = [["255 0 0", "0 0 255", "255 0 0", "0 0 255"], Array.from({ length: 4 }, () => "255 255 255")];
  const seen: string[] = [];
  // 60 pictures are 25 steps, so 3 turns, each one at its own time between two steps.
  for (let picture = 0; picture < 60; picture += 1) {
    await page.evaluate(() => window.__frame?.(1000 / 144));
    seen.push((await colorsAt(page, points)).join());
  }
  const [onTheRight, onTheLeft] = [[...flags, ...nothing].join(), [...nothing, ...flags].join()];
  // Nothing is drawn before the first pose. From there on, an empty picture is a fault.
  const drawn = seen.slice(seen.findIndex((one) => one !== [...nothing, ...nothing].join()));
  const changes = drawn.filter((one, i) => one !== drawn[i - 1]);
  expect(changes).toEqual([onTheRight, onTheLeft, onTheRight, onTheLeft]);
});

for (const { physicsHz, url, where, hidden } of [
  { physicsHz: 60, url: "http://127.0.0.1:4185/", where: "enter", hidden: 0 },
  { physicsHz: 0, url: "http://127.0.0.1:4186/", where: "enter", hidden: 0 },
  // Spawned after the poses of that frame: hidden for this one, never at the origin.
  { physicsHz: 60, url: "http://127.0.0.1:4185/", where: "update", hidden: 1 },
  { physicsHz: 0, url: "http://127.0.0.1:4186/", where: "update", hidden: 1 },
] as const) {
  test(`physicsHz ${physicsHz}: a coin spawned in the ${where} of a modal is hidden for ${hidden} frame, then at its place while it is open and after`, async ({
    page,
  }) => {
    await ownTheClock(page);
    await page.setViewportSize(VIEWPORT);
    await page.goto(url);
    await page.waitForFunction(() => (window.__pending?.() ?? 0) > 0, null, { polling: 50 });
    const seen = await page.evaluate(
      async ({ centre, where: at }) => {
        if (window.holdLab !== undefined) window.holdLab.where = at;
        /** What the browser would paint now, with or without a render of the game since the last call. */
        const paint = (): string => {
          const coin = document.querySelector<HTMLElement>('[data-shot="coin"]');
          if (!coin?.checkVisibility({ visibilityProperty: true })) return "hidden";
          const box = coin.getBoundingClientRect();
          return `${Math.round(box.x - centre.x)},${Math.round(box.y - centre.y)}`;
        };
        const frames = async (count: number): Promise<string[]> => {
          const looks: string[] = [];
          for (let frame = 0; frame < count; frame += 1) {
            await window.__frame?.(1000 / 144);
            looks.push(paint());
          }
          return looks;
        };
        await frames(10);
        const pushed = await window.holdLab?.pause();
        const open = await frames(20);
        const closed = await window.holdLab?.back();
        return { ok: [pushed?.ok, closed?.ok], open, after: [paint(), ...(await frames(20))] };
      },
      { centre: { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 }, where },
    );
    expect(seen.ok).toEqual([true, true]);
    expect(seen.open).toEqual(
      Array.from({ length: 20 }, (_, frame) => (frame < hidden ? "hidden" : "300,200")),
    );
    expect(seen.after).toEqual(Array.from({ length: 21 }, () => "300,200"));
  });
}
