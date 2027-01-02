import { test } from "@playwright/test";
import { start, VIEWPORT, warm, white } from "./support/tints.js";
const TINTS = ["#ff8800", "#00ff88", "#8800ff", "#88ff00", "#0088ff"] as const;
const COUNTS = (process.env.COUNTS ?? "5,10,20,40,80,160").split(",").map(Number);
const ROUNDS = Number(process.env.ROUNDS ?? 3);
test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
test.describe.configure({ mode: "serial" });
test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
for (let round = 1; round <= ROUNDS; round += 1)
  for (const count of COUNTS)
    test(`${round}: ${count}`, async ({ page, baseURL }) => {
      test.setTimeout(120_000);
      await start(page, baseURL);
      const image = await white(page);
      const seen = await page.evaluate(async ([file, tints, actors, seconds]) => {
        const { port1, port2 } = new MessageChannel();
        const names = Array.from({ length: actors }, (_, i) => `a${i}`);
        const lookOf = (frame: number, i: number) => ({ frame: [((Math.floor(frame / 2) + i * 3) % 16) * 20, 0, 256, 256] as const, tint: tints[i % tints.length] });
        for (const [i, one] of names.entries()) globalThis.__images?.spawn(one, { image: file, w: 40, ...lookOf(0, i) }, [(i % 10) * 44 - 200, (Math.floor(i / 10) % 7) * 44 - 130]);
        let frame = 0;
        let out = { work: [0], frames: 0, canvases: 0 };
        for (const length of [2, seconds]) {
          const work: number[] = [];
          let frames = 0;
          const end = performance.now() + length * 1000;
          while (performance.now() < end) {
            const from = performance.now();
            frame += 1;
            frames += 1;
            if (frame % 2 === 0) for (const [i, one] of names.entries()) globalThis.__images?.set(one, lookOf(frame, i));
            await new Promise<void>((done) => { port1.onmessage = () => done(); port2.postMessage(0); });
            if (frame % 2 === 0) work.push(performance.now() - from);
            await new Promise(requestAnimationFrame);
          }
          out = { work, frames, canvases: document.querySelectorAll("[data-gwen-slot] canvas").length };
        }
        return out;
      }, [image, TINTS, count, 4] as const);
      const all = seen.work.sort((a, b) => a - b);
      const at = (part: number) => all[Math.floor(all.length * part)]?.toFixed(1);
      process.stdout.write(`COUNT | ${round} | ${String(count).padStart(3)} | fps ${(seen.frames / 4).toFixed(1)} | p50 ${at(0.5)} | p95 ${at(0.95)} | canvases ${seen.canvases}\n`);
    });
