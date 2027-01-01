/** What a map costs in the frame of a game (#149, A5), over the same scene without it, in the same run. */
import { expect, test } from "@playwright/test";
import { add, block, call, GAME, PLAIN, start } from "./support/backdrop.js";

test.use({ ...GAME, viewport: { width: 1280, height: 720 } });

test("a map of 100 by 40 tiles under a camera that moves takes less than 1 ms of a frame", async ({ page }) => {
  await page.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window);
    const { port1, port2 } = new MessageChannel();
    let [last, before, sum] = [0, 0, 0];
    // The game draws after an `await`. This message comes once the browser has painted the frame.
    port1.onmessage = () => Reflect.set(globalThis, "__work", (sum += performance.now() - before));
    window.requestAnimationFrame = (run) =>
      next((now) => {
        if (now !== last) {
          [last, before] = [now, performance.now()];
          port2.postMessage(0);
        }
        run(now);
      });
  });
  await start(page);
  const id = await add(page, { maps: [{ grid: block(100, 40), image: PLAIN }] });
  /** The milliseconds of work in a frame. The frames are those of the browser. */
  const work = async (visible: boolean): Promise<number> => {
    await call(page, "set", id, 0, { visible });
    await call(page, "drawn");
    return page.evaluate(async () => {
      const before = Number(Reflect.get(globalThis, "__work"));
      for (let i = 0; i < 60; i += 1) {
        globalThis.__backdrops.look?.([800 + i * 3.3, 320 + i * 1.1, 1]);
        await new Promise((done) => requestAnimationFrame(done));
      }
      return (Number(Reflect.get(globalThis, "__work")) - before) / 60;
    });
  };
  await work(true);
  const passes: number[] = [];
  for (let i = 0; i < 5; i += 1) passes.push(-(await work(false)) + (await work(true)));
  const all = passes.sort((a, b) => a - b).map((one) => one.toFixed(3));
  process.stdout.write(`work of a map in a frame, in ms: ${all.join(" ")}\n`);
  expect(Number(all[2])).toBeLessThan(1);
});
