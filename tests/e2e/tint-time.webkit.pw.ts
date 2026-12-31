/** In WebKit, over the limit of 16 MB: when tinted pictures are soft and sharp again, in seconds of the game (#107). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { parts, stage } from "./support/pace.js";
import type { Act } from "./support/pace.js";
import { start, VIEWPORT, warm, white } from "./support/tints.js";

/** 64 files: a crowd. And 16. */
const RUN = parts(16);
const WALK = parts(4, 17);
/** The same walk, slower: fewer parts to paint. */
const SLOW = parts(4, 17, 8);
type Stage = Awaited<ReturnType<typeof stage>>;
/** Whether the first actor, which does not move, is soft at each of these times. */
const stops = async ({ play }: Stage, act: Omit<Act, "seconds" | "still">, times: readonly number[]) => {
  const seen: boolean[] = [];
  let before = 0;
  for (const time of times) {
    seen.push((await play({ ...act, seconds: time - before, still: 1 })).first);
    before = time;
  }
  return seen;
};
/** The same 16 parts, the last one for some seconds more. Three turns, then some frames: the first actor is on a short part. */
const posed = async ({ play }: Stage, seconds: number) => {
  const turn = [...RUN, ...parts(1, 15, seconds * 30)];
  await play({ turn, seconds: (turn.length * 3 + 10) / 30 });
  return turn;
};

test.describe("over the limit", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
  test.beforeEach(({ page, baseURL }) => start(page, baseURL));

  for (const rate of [30, 60, 120])
    test(`a picture that stops is sharp 1 second later at ${rate} frames a second`, async ({ page }) => {
      const game = await stage(page, { rate });
      expect((await game.play({ turn: RUN, seconds: 96 / rate })).soft).toBe(4);
      expect(await stops(game, { turn: RUN }, [0.9, 1.1])).toEqual([true, false]);
    });

  for (const rate of [30, 120])
    test(`a picture that stops after an animation that it plays once is sharp 4 seconds later at ${rate} frames a second`, async ({ page }) => {
      const game = await stage(page, { rate });
      await game.play({ turn: parts(4, 25, rate * 0.9), seconds: 3.6, apart: 0 });
      // The three others are a crowd: 63 files.
      expect(await stops(game, { turn: parts(21) }, [3, 3.2])).toEqual([true, false]);
    });

  test("poses of 1.2 to 3 seconds in no order do not go from soft to sharp", async ({ page }) => {
    const { play } = await stage(page);
    // Longer than all the poses that follow: it is not forgotten, and the crowd is there to the end.
    await play({ turn: parts(24), seconds: 2.4 });
    const poses = [[0, 1.2], [3, 2.6], [1, 3], [4, 1.4], [0, 2.2], [2, 1.2], [5, 2.8], [1, 1.3], [3, 3], [2, 1.5]] as const;
    const turn = poses.flatMap(([part, seconds]) => parts(1, 25 + part, seconds * 30));
    await play({ turn, seconds: 0.1 });
    expect(await play({ turn, seconds: 20 })).toMatchObject({ changes: 0, soft: 4 });
  });

  test("a picture that stops is sharp after twice the longest pose of its animation", async ({ page }) => {
    const game = await stage(page);
    expect(await stops(game, { turn: await posed(game, 1.4) }, [2.7, 3.1])).toEqual([true, false]);
  });

  test("a picture that stops is sharp after 4 seconds at most", async ({ page }) => {
    const game = await stage(page);
    expect(await stops(game, { turn: await posed(game, 3) }, [3.9, 4.1])).toEqual([true, false]);
  });

  const forgets = (what: string, next: (page: Page) => Promise<Omit<Act, "seconds">>) =>
    test(`the longest pose is forgotten with ${what}`, async ({ page }) => {
      const act = await next(page);
      const game = await stage(page);
      await posed(game, 3);
      await game.play({ ...act, seconds: 2.4 });
      expect(await stops(game, act, [0.9, 1.1])).toEqual([true, false]);
    });
  forgets("the animation", async () => ({ turn: parts(16, 20) }));
  forgets("the picture", async (page) => ({ turn: RUN, image: await white(page, "other") }));

  test("a pause does not count for a picture that stops, but it does in a scene over it", async ({ page }) => {
    const game = await stage(page);
    await game.play({ turn: RUN, seconds: 2.4 });
    await stops(game, { turn: RUN }, [0.5]);
    await page.evaluate(() => void globalThis.__images?.cover());
    const over = await game.play({ turn: RUN, seconds: 2.4, still: 1, over: true });
    expect([over.first, over.over]).toEqual([true, true]);
    // It has stopped too.
    const both = await game.play({ turn: RUN, seconds: 1.1, still: 1 });
    expect([both.first, both.over]).toEqual([true, false]);
  });

  test("a pause does not end a crowd", async ({ page }) => {
    const { play } = await stage(page);
    await play({ turn: RUN, seconds: 1.6 });
    // Its last turn takes 1 second to be forgotten.
    await play({ turn: WALK, seconds: 2 });
    const end = await page.evaluateHandle(() => globalThis.__images?.hold());
    await play({ turn: SLOW, seconds: 6 });
    await end.evaluate((go) => go?.());
    expect((await play({ turn: SLOW, seconds: 1.8 })).soft).toBe(4);
    // 4 seconds with no crowd, and the time that its last turn takes to be forgotten.
    expect((await play({ turn: SLOW, seconds: 1.2 })).soft).toBe(0);
  });

  test("a picture that is set after its actor has ended takes nothing from the count of the others", async ({ page }) => {
    const { play, leave } = await stage(page, { twins: true });
    expect((await play({ turn: RUN, seconds: 2.4 })).soft).toBe(8);
    await leave();
    // The four others want 64 files. Were they counted out, the crowd would end after 4 seconds.
    expect((await play({ turn: RUN, seconds: 5 })).soft).toBe(4);
  });

  test("a rare attack in a long walk changes no picture and makes no file, once it came back", async ({ page }) => {
    const { play } = await stage(page);
    const walk = (times: number) => Array.from({ length: times }, () => parts(4, 20)).flat();
    // 9 seconds, with the attack after 2. Two attacks for each one, then one more.
    const act = { turn: [...walk(8), ...parts(16), ...walk(22)], apart: 10 } as const;
    await play({ ...act, seconds: 12.5 });
    expect(await play({ ...act, seconds: 9 })).toMatchObject({ changes: 0, files: 0 });
  });

  test("a crowd that came back is waited for, and a picture that stops meanwhile is sharp 1 second later", async ({ page }) => {
    const game = await stage(page);
    const { play } = game;
    await play({ turn: RUN, seconds: 3 });
    // With fewer than 60 parts between, the two runs are one animation.
    await play({ turn: WALK, seconds: 3 });
    expect((await play({ turn: SLOW, seconds: 7 })).soft).toBe(0);
    await play({ turn: RUN, seconds: 3 });
    // The run had 45 parts: as many of the walk, and it is forgotten.
    await play({ turn: WALK, seconds: 3 });
    // More than the 4 seconds of a crowd that comes once.
    expect((await play({ turn: SLOW, seconds: 5 })).soft).toBe(4);
    // A part of this walk is there for up to 0.3 seconds when the picture stops.
    expect(await stops(game, { turn: SLOW }, [0.7, 1.1])).toEqual([true, false]);
    expect((await play({ turn: SLOW, seconds: 1, still: 1 })).soft).toBe(3);
    // 10 seconds were between the two crowds: it is 15 after the end of the second one, 3 seconds in the walk.
    expect((await play({ turn: SLOW, seconds: 10 })).soft).toBe(0);
  });

  test("under the limit, parts that show once are not a crowd for a moment", async ({ page }) => {
    const { play } = await stage(page);
    await play({ turn: RUN, seconds: 32 / 30, apart: 0 });
    expect((await play({ turn: WALK, seconds: 1, apart: 0 })).soft).toBe(0);
  });
});
