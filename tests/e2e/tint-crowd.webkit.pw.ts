/** In WebKit, the crowds of small tinted pictures: which ones have files, and that none changes at each turn (#96). */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { AssetRef, HexColor } from "../../src/visual.js";
import { pace } from "./support/pace.js";
import type { Pace } from "./support/pace.js";
import { counted, filesOf, settle, start, VIEWPORT, warm, white } from "./support/tints.js";

const TINTS = ["#ff8800", "#00ff88", "#8800ff", "#88ff00", "#0088ff"] as const;
/** `count` parts from `first`, each for `held` frames. Each part and colour is a file of 0.26 MB: 61 are 16 MB. */
const parts = (count: number, first = 0, held = 2) =>
  Array.from({ length: count * held }, (_, frame) => first + Math.floor(frame / held));

interface Play {
  readonly image: AssetRef<"image">;
  readonly tints: readonly HexColor[];
  /** The part of each frame, again and again. Each actor is 7 frames later than the one before, or `apart`. */
  readonly turn: readonly number[];
  readonly apart?: number;
  /** Plays first until no canvas shows for a whole turn, 600 frames at most, and counts nothing. */
  readonly sharp?: boolean;
  readonly frames: number;
  readonly from?: number;
  /** Gives the frames, 60 for a second of the game. If not, the screen does. */
  readonly time?: Pace;
}

/**
 * An actor for each colour, 5 at least, plays `turn`. Gives the changes of way, the most canvases in a frame, and the
 * ones that are left.
 */
const play = (page: Page, { image, tints, turn, frames, apart = 7, sharp = false, from = 0, time }: Play) =>
  page.evaluate(async ([file, colors, shown, count, later, first, files, given]) => {
    const all = Array.from({ length: Math.max(5, colors.length) }, (_, i) => `a${i}`);
    const partOf = (frame: number, i: number) => shown[(frame + i * later) % shown.length] ?? 0;
    const lookOf = (frame: number, i: number) => ({ frame: [partOf(frame, i) * 20, 0, 256, 256], tint: colors[i % colors.length] }) as const;
    if (first === 0) for (const [i, name] of all.entries()) globalThis.__images?.spawn(name, { image: file, w: 40, ...lookOf(0, i) }, [i * 60 - 150, 0]);
    const canvases = () => document.querySelectorAll("[data-gwen-slot] canvas").length;
    let frame = first;
    const next = async () => {
      for (const [i, name] of all.entries())
        if (frame === first || partOf(frame, i) !== partOf(frame - 1, i)) globalThis.__images?.set(name, lookOf(frame, i));
      frame += 1;
      await (given ? given.frame() : new Promise(requestAnimationFrame));
    };
    for (let [left, none] = [600, 0]; files && left > 0 && none < shown.length; left -= 1) {
      await next();
      none = canvases() > 0 ? 0 : none + 1;
    }
    let changes = 0;
    let most = 0;
    const watch = new MutationObserver((seen) => void (changes += seen.filter(({ addedNodes }) => addedNodes.length > 0).length));
    for (const el of document.querySelectorAll("[data-gwen-slot] > div")) watch.observe(el, { childList: true });
    for (const last = frame + count; frame < last; ) {
      await next();
      most = Math.max(most, canvases());
    }
    watch.disconnect();
    return { changes, most, left: canvases() };
  }, [image, tints, turn, frames, apart, from, sharp, time] as const);

test.describe("a crowd of small tinted pictures", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
  test.beforeEach(({ page, baseURL }) => start(page, baseURL));

  test("two colours written in six ways are two colours", async ({ page }) => {
    const image = await white(page);
    const tints = ["#ffaa00", "#00aaff", "#FFAA00", "#00AAFF", "#fa0", "#0af"] as const;
    expect((await play(page, { image, tints, turn: parts(16), apart: 6, sharp: true, frames: 32 })).left).toBe(0);
  });

  test("40 pictures that stay still take another colour with no canvas", async ({ page }) => {
    const image = await white(page);
    const files = await filesOf(page);
    await page.evaluate((file) => {
      for (let i = 0; i < 40; i += 1)
        globalThis.__images?.spawn(`a${i}`, { image: file, frame: [i * 20, 0, 256, 256], w: 40, tint: "#ff8800" }, [(i % 10) * 44 - 200, Math.floor(i / 10) * 44 - 100]);
    }, image);
    await files.evaluate(({ ready }) => ready());
    // Only what is held stays.
    await page.requestGC();
    await settle(page, 3);
    const seen = await page.evaluate(async () => {
      const canvases: number[] = [];
      for (let i = 0; i < 40; i += 1) globalThis.__images?.set(`a${i}`, { tint: "#ff0000" });
      for (let frame = 0; frame < 8; frame += 1) {
        canvases.push(document.querySelectorAll("[data-gwen-slot] canvas").length);
        await new Promise(requestAnimationFrame);
      }
      return canvases;
    });
    expect(seen).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test("over the limit, with a part that stays ten times longer than the others: none changes", async ({ page }) => {
    const image = await white(page);
    const count = await counted(page);
    const time = await pace(page, 60);
    // 80 files.
    const turn = [...parts(1, 0, 20), ...parts(15, 1)];
    await play(page, { image, tints: TINTS, turn, frames: 150, time });
    const before = await count.evaluate(({ made }) => made);
    expect(await play(page, { image, tints: TINTS, turn, frames: 100, from: 150, time })).toEqual({ changes: 0, most: 5, left: 5 });
    expect(await count.evaluate(({ made }) => made) - before).toBe(0);
  });

  test("over the limit, with a part that stays 14 to 55 frames, never the same: none changes", async ({ page }) => {
    const image = await white(page);
    const time = await pace(page, 60);
    // 4 turns of 16 parts, 251 frames. 80 files.
    const turn = [24, 38, 14, 55].flatMap((held) => [...parts(1, 0, held), ...parts(15, 1)]);
    await play(page, { image, tints: TINTS, turn, frames: 130, apart: 50, time });
    expect(await play(page, { image, tints: TINTS, turn, frames: 130, from: 130, apart: 50, time })).toEqual({ changes: 0, most: 5, left: 5 });
  });

  test("under the limit, a long animation does not count for longer when it is played again", async ({ page }) => {
    const image = await white(page);
    const time = await pace(page, 60);
    const walk = { image, tints: TINTS, turn: parts(4, 17), apart: 0, time } as const;
    // 80 files, twice, with 64 parts of the walk between.
    await play(page, { ...walk, turn: parts(16), frames: 32 });
    await play(page, { ...walk, frames: 128, from: 32 });
    await play(page, { ...walk, turn: parts(16), frames: 32, from: 160 });
    // The turn has 20 parts, for as many parts, and then the 4 of the walk again: far sooner than the 80 parts between the attacks.
    await play(page, { ...walk, frames: 96, from: 192 });
    // The crowd counts for 4 seconds once it is over: to frame 464. With 80 parts, it would be longer.
    expect((await play(page, { ...walk, frames: 162, from: 288 })).left).toBe(5);
    await play(page, { ...walk, frames: 30, from: 450 });
    expect(await play(page, { ...walk, frames: 32, from: 480 })).toEqual({ changes: 0, most: 0, left: 0 });
  });

  test("under the limit, parts that show once do not count: an intro, then a hit in a walk", async ({ page }) => {
    const image = await white(page);
    const time = await pace(page, 60);
    // 80 parts in their colour, once. Then 20.
    await play(page, { image, tints: TINTS, turn: parts(16), frames: 32, apart: 0, time });
    const walk = { image, tints: TINTS, turn: parts(4, 17), apart: 0, time } as const;
    // Files come in a frame here. A crowd that was seen would be there for 4 seconds.
    await play(page, { ...walk, frames: 64, from: 32 });
    expect(await play(page, { ...walk, frames: 32, from: 96 })).toEqual({ changes: 0, most: 0, left: 0 });
    await play(page, { image, tints: TINTS, turn: [25], frames: 4, from: 128, time });
    // The hit stays as it came. The walk has its files.
    await play(page, { ...walk, frames: 4, from: 132 });
    expect(await play(page, { ...walk, frames: 64, from: 136 })).toEqual({ changes: 0, most: 0, left: 0 });
  });

  test("under the limit again, the pictures have their files back 4 seconds later", async ({ page }) => {
    const image = await white(page);
    const time = await pace(page, 60);
    const crowd = { image, turn: parts(16), apart: 6, time } as const;
    expect((await play(page, { ...crowd, tints: TINTS, frames: 96 })).left).toBe(5);
    // 48 files of 61.
    const fewer = { ...crowd, tints: TINTS.slice(0, 3) } as const;
    expect((await play(page, { ...fewer, frames: 64, from: 96 })).left).toBe(5);
    // To frame 344.
    expect((await play(page, { ...fewer, frames: 170, from: 160 })).left).toBe(5);
    await play(page, { ...fewer, frames: 30, from: 330 });
    expect(await play(page, { ...fewer, frames: 32, from: 360 })).toEqual({ changes: 0, most: 0, left: 0 });
  });

  test("a crowd that is gone does not count", async ({ page }) => {
    const image = await white(page);
    const time = await pace(page, 60);
    await page.evaluate(async ([file, tints, given]) => {
      const frameOf = (time: number) => ({ frame: [(time % 16) * 20, 0, 256, 256] }) as const;
      const ends = tints.map((tint, i) => globalThis.__images?.spawn(`b${i}`, { image: file, w: 40, tint, ...frameOf(0) }, [i * 44, 90]));
      for (let frame = 0; frame < 64; frame += 1) {
        for (const i of tints.keys()) globalThis.__images?.set(`b${i}`, frameOf(Math.floor(frame / 2)));
        await given.frame();
      }
      for (const end of ends) end?.();
    }, [image, TINTS, time] as const);
    // 48 files, in other parts than the 80 of the first crowd.
    const next = { image, tints: TINTS.slice(0, 3), turn: parts(16, 20), apart: 6, time } as const;
    expect((await play(page, { ...next, frames: 64 })).left).toBe(5);
    // To frame 248: 4 seconds after its last one.
    expect((await play(page, { ...next, frames: 170, from: 64 })).left).toBe(5);
    await play(page, { ...next, frames: 30, from: 234 });
    expect(await play(page, { ...next, frames: 32, from: 264 })).toEqual({ changes: 0, most: 0, left: 0 });
  });

  test("over the limit, a picture set after its actor has ended takes nothing from the count of the others", async ({ page }) => {
    const image = await white(page);
    const time = await pace(page, 60);
    const left = await page.evaluate(async ([file, tints, given]) => {
      const frameOf = (time: number) => ({ frame: [(time % 16) * 20, 0, 256, 256] }) as const;
      const names = tints.flatMap((_, i) => [`stays${i}`, `ends${i}`]);
      // Two actors in each colour, with the same animation: the same 80 files.
      const ends = names.map((name, i) => globalThis.__images?.spawn(name, { image: file, w: 40, tint: tints[i >> 1], ...frameOf(0) }, [i * 44 - 200, 0]));
      let frame = 0;
      /** The fewest canvases in a frame: with a wrong count, they come and go. */
      const play = async (frames: number, moving: readonly string[]) => {
        let fewest = names.length;
        for (const last = frame + frames; frame < last; frame += 1) {
          for (const name of moving) globalThis.__images?.set(name, frameOf(Math.floor(frame / 2)));
          await given.frame();
          fewest = Math.min(fewest, document.querySelectorAll("[data-gwen-slot] canvas").length);
        }
        return fewest;
      };
      await play(80, names);
      const before = await play(16, names);
      for (const [i, end] of ends.entries()) if (i % 2) end?.();
      // A GIF has no canvas and no file.
      for (const name of names.filter((_, i) => i % 2)) globalThis.__images?.set(name, { image: { kind: "image", key: "late", url: "/late.gif" } });
      const stay = names.filter((_, i) => i % 2 === 0);
      await play(32, stay);
      // 5 seconds. Were the crowd over, the pictures would have their files after 4.
      return { before, after: await play(300, stay) };
    }, [image, TINTS, time] as const);
    expect(left).toEqual({ before: 10, after: 5 });
  });

  test("over the limit, a long pause changes nothing", async ({ page }) => {
    const image = await white(page);
    const count = await counted(page);
    const crowd = { image, tints: TINTS, turn: parts(16), apart: 6 } as const;
    await play(page, { ...crowd, frames: 96 });
    // 4 seconds. This animation has stopped after 1: none waits for longer than 4.
    await settle(page, 260);
    await page.requestGC();
    // Each one stayed on its part, so each one has its file: it leaves it once.
    const before = await count.evaluate(({ made }) => made);
    await play(page, { ...crowd, frames: 8, from: 96 });
    expect(await play(page, { ...crowd, frames: 32, from: 104 })).toEqual({ changes: 0, most: 5, left: 5 });
    expect(await count.evaluate(({ made }) => made) - before).toBe(0);
  });

  test("a file with no colour that is decoded after the coloured one is there for another colour", async ({ page }) => {
    const image = await white(page);
    const files = await filesOf(page);
    const seen = await page.evaluate(async ([file, { ready }]) => {
      const { decode } = HTMLImageElement.prototype;
      const late: (() => void)[] = [];
      let asked = 0;
      // The coloured one is asked first.
      HTMLImageElement.prototype.decode = async function () {
        asked += 1;
        if (asked === 2) await new Promise<void>((go) => late.push(go));
        return decode.call(this);
      };
      globalThis.__images?.spawn("hero", { image: file, frame: [0, 0, 256, 256], w: 40, tint: "#ff8800" }, [0, 0]);
      await ready();
      const canvases = [document.querySelectorAll("[data-gwen-slot] canvas").length];
      for (const go of late) go();
      await ready();
      return { asked, waited: late.length, canvases };
    }, [image, files] as const);
    expect(seen).toEqual({ asked: 2, waited: 1, canvases: [0] });
    // Only what a picture holds is left.
    await page.evaluate(async ([file, { ready }]) => {
      // More than 16 MB of other files.
      for (let i = 0; i < 70; i += 1)
        globalThis.__images?.spawn(`a${i}`, { image: file, frame: [i * 10 + 5, 300, 256, 256], w: 20, tint: "#00ff88" }, [(i % 14) * 30 - 200, Math.floor(i / 14) * 30 - 160]);
      await ready();
    }, [image, files] as const);
    await page.requestGC();
    await settle(page, 3);
    await page.evaluate(() => globalThis.__images?.set("hero", { tint: "#ff0000" }));
    expect(await page.locator("[data-gwen-slot] canvas").count()).toBe(0);
  });
});
