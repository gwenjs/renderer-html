/** The pictures between two levels (#74). Real build, real Chromium, the pictures it paints. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ownTheClock } from "./support/clock.js";
import { colorsAt, film, VIEWPORT } from "./support/pixels.js";
import type { Point } from "./support/pixels.js";

const LEVELS = "http://127.0.0.1:4189/";
const [RED, BLUE, WHITE] = ["255 0 0", "0 0 255", "255 255 255"];
/** In the wall of the meadow and in the one of the cave, then in their heroes. */
const POINTS: Point[] = [[-250, 20], [250, 20], [-280, 120], [220, 120]];
const MEADOW = [RED, WHITE, RED, WHITE];
const CAVE = [WHITE, BLUE, WHITE, BLUE];

/** The levels of each picture that is not like the one before, `walls:heroes`. */
function changesOf(pictures: string[][]): string[] {
  const drawn = (meadow: string | undefined, cave: string | undefined) => (meadow === RED ? "meadow" : "") + (cave === BLUE ? "cave" : "");
  return pictures.map(([a, b, c, d]) => `${drawn(a, b)}:${drawn(c, d)}`).filter((one, i, all) => one !== all[i - 1]);
}

type Move = readonly [to: "meadow" | "cave", verb?: "push" | "back"];

/** Start in the meadow, make each move in turn, and give the levels of each picture that is not like the one before. */
async function walk(page: Page, moves: readonly Move[], slow?: typeof globalThis.__slow, hash = ""): Promise<string[]> {
  await page.setViewportSize(VIEWPORT);
  await page.goto(LEVELS + hash);
  await expect.poll(() => colorsAt(page, POINTS)).toEqual(MEADOW);
  const stop = await film(page, POINTS);
  for (const [to, verb] of moves) {
    await page.evaluate((next) => void Object.assign(globalThis, next), { __door: to, __verb: verb, __slow: slow });
    await expect.poll(() => colorsAt(page, POINTS)).toEqual(to === "cave" ? CAVE : MEADOW);
  }
  return changesOf(await stop());
}
const [IN_MEADOW, IN_CAVE] = ["meadow:meadow", "cave:cave"];

test("from one level to the next, no picture has an empty world, and none has the two levels", async ({ page }) => {
  const seen = await walk(page, [["cave"], ["meadow"], ["cave"], ["meadow"]]);
  expect(seen).toEqual([IN_MEADOW, IN_CAVE, IN_MEADOW, IN_CAVE, IN_MEADOW]);
});

for (const slow of ["preload", "transition", "exit"] as const)
  test(`a navigation whose ${slow} lasts: the old level stays alone, then the two change on one picture`, async ({ page }) => {
    expect(await walk(page, [["cave"], ["meadow"]], slow)).toEqual([IN_MEADOW, IN_CAVE, IN_MEADOW]);
  });

test("a push from a level that is kept asleep, and the back to it: no picture has an empty world, and none has the two levels", async ({
  page,
}) => {
  const seen = await walk(page, [["cave", "push"], ["meadow", "back"], ["cave", "push"], ["meadow", "back"]]);
  expect(seen).toEqual([IN_MEADOW, IN_CAVE, IN_MEADOW, IN_CAVE, IN_MEADOW]);
});

for (const slow of [undefined, "preload", "transition", "exit"] as const)
  test(`a wall made of tiles changes with the rest of its level${slow ? `, also when the ${slow} lasts` : ""}`, async ({ page }) => {
    const moves = [["cave", "push"], ["meadow", "back"], ["cave"], ["meadow"]] as const;
    expect(await walk(page, moves, slow, "#tiles")).toEqual([IN_MEADOW, IN_CAVE, IN_MEADOW, IN_CAVE, IN_MEADOW]);
  });

test("at 144 pictures a second, each picture has the old level or the new one, whole, whatever the time left to the next step", async ({
  page,
}) => {
  await ownTheClock(page);
  await page.setViewportSize(VIEWPORT);
  await page.goto(LEVELS);
  await page.waitForFunction(() => (window.__pending?.() ?? 0) > 0, null, { polling: 50 });
  const frames = (count: number) =>
    page.evaluate(async (many) => {
      for (let frame = 0; frame < many; frame += 1) await window.__frame?.(1000 / 144);
    }, count);
  await frames(12);
  const doors = ["cave", "meadow"] as const;
  const changes: string[] = [];
  // 144 pictures have 60 steps: the time left to the next step comes back every 12 pictures. 13 by change see them all.
  for (let change = 0; change < 12; change += 1) {
    await page.evaluate((door) => void (globalThis.__door = door), doors[change % 2]);
    const seen = [await colorsAt(page, POINTS)];
    for (let picture = 0; picture < 5; picture += 1) {
      await frames(1);
      seen.push(await colorsAt(page, POINTS));
    }
    changes.push(changesOf(seen).join(" > "));
    await frames(8);
  }
  const [there, back] = [`${IN_MEADOW} > ${IN_CAVE}`, `${IN_CAVE} > ${IN_MEADOW}`];
  expect(changes).toEqual(Array.from({ length: 12 }, (_, change) => (change % 2 === 0 ? there : back)));
});
