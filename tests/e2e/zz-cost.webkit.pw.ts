/** Not to merge. What ONE page of tinted animations costs, with the frames of the screen and the canvases of the game. */
import { execFileSync } from "node:child_process";
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { start, VIEWPORT, warm, white } from "./support/tints.js";

const TINTS = ["#ff8800", "#00ff88", "#8800ff", "#88ff00", "#0088ff"] as const;
const SECONDS = 10;
/** Seconds of processor, by program: the browser of this test alone, and the windows of macOS. */
const used = () => {
  const all = new Map<string, number>();
  for (const line of execFileSync("ps", ["-Ao", "time=,comm="], { encoding: "utf8" }).split("\n")) {
    const [, time, name] = /^\s*([\d:.]+)\s+(.*)$/.exec(line) ?? [];
    if (!time || !name || !(name.includes("ms-playwright") || name.includes("WindowServer"))) continue;
    const seconds = time.split(":").reduce((sum, one) => sum * 60 + Number(one), 0);
    const short = name.split("/").pop() ?? name;
    all.set(short, (all.get(short) ?? 0) + seconds);
  }
  return all;
};
const load = () => execFileSync("sysctl", ["-n", "vm.loadavg"], { encoding: "utf8" }).trim();
const running = () => execFileSync("ps", ["-AM"], { encoding: "utf8", maxBuffer: 1e8 }).split("\n").filter((line) => /^\S*\s+\d+\s+(\S+\s+)?[\d.]+\s+R/.test(line)).length;

async function measure(page: Page, name: string, parts: number, tinted: boolean, count: number, memory: boolean) {
  if (memory)
    await page.evaluate(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = new Proxy(getContext, { apply: (own, canvas, [kind]) => Reflect.apply(own, canvas, [kind, { willReadFrequently: true }]) });
    });
  const image = await white(page);
  const before = used();
  const threads: number[] = [];
  const timer = setInterval(() => threads.push(running()), 1000);
  const seen = await page.evaluate(
    async ([file, tints, many, colours, actors, seconds]) => {
      const { toBlob } = HTMLCanvasElement.prototype;
      let files = 0;
      HTMLCanvasElement.prototype.toBlob = function (...given) {
        files += 1;
        toBlob.apply(this, given);
      };
      const { port1, port2 } = new MessageChannel();
      const names = Array.from({ length: actors }, (_, i) => `a${i}`);
      const lookOf = (frame: number, i: number) => ({
        frame: [((Math.floor(frame / 2) + i * 3) % many) * 20, 0, 256, 256] as const,
        ...(colours ? { tint: tints[i % tints.length] } : {}),
      });
      for (const [i, one] of names.entries()) globalThis.__images?.spawn(one, { image: file, w: 40, ...lookOf(0, i) }, [(i % 10) * 44 - 200, Math.floor(i / 10) * 44 - 100]);
      const out: { work: number[]; gaps: number[]; files: number; canvases: number }[] = [];
      let frame = 0;
      for (const length of [1, seconds - 1]) {
        const work: number[] = [];
        const gaps: number[] = [];
        files = 0;
        const end = performance.now() + length * 1000;
        let last = await new Promise<number>(requestAnimationFrame);
        while (performance.now() < end) {
          const from = performance.now();
          frame += 1;
          if (frame % 2 === 0) for (const [i, one] of names.entries()) globalThis.__images?.set(one, lookOf(frame, i));
          await new Promise<void>((done) => {
            port1.onmessage = () => done();
            port2.postMessage(0);
          });
          work.push(performance.now() - from);
          const now = await new Promise<number>(requestAnimationFrame);
          gaps.push(now - last);
          last = now;
        }
        out.push({ work, gaps, files, canvases: document.querySelectorAll("[data-gwen-slot] canvas").length });
      }
      return out;
    },
    [image, TINTS, parts, tinted, count, SECONDS] as const,
  );
  clearInterval(timer);
  const after = used();
  const at = (list: number[], part: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))]?.toFixed(1);
  for (const [i, one] of seen.entries())
    process.stdout.write(`COST ${name} | ${i ? "after" : "first second"} | frames ${one.gaps.length} | work p50 ${at(one.work, 0.5)} p95 ${at(one.work, 0.95)} max ${at(one.work, 1)} ms | gap p50 ${at(one.gaps, 0.5)} p95 ${at(one.gaps, 0.95)} max ${at(one.gaps, 1)} ms | files ${one.files} | canvases ${one.canvases}\n`);
  const cpu = [...after].map(([who, time]) => `${who} ${(((time - (before.get(who) ?? 0)) / SECONDS) * 100).toFixed(0)} %`).join(", ");
  process.stdout.write(`COST ${name} | processor ${cpu} | threads that run ${threads.join(" ")} | load ${load()}\n`);
}

test.describe("one page", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  test.describe.configure({ mode: "serial" });
  test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
  test.beforeEach(({ page, baseURL }) => start(page, baseURL));
  for (const round of [1, 2, 3])
    for (const [name, parts, tinted, count, memory] of [
      ["5 pictures, 16 parts, no tint", 16, false, 5, false],
      ["5 pictures, 4 parts, 5 tints: under the limit", 4, true, 5, false],
      ["5 pictures, 16 parts, 5 tints: a crowd", 16, true, 5, false],
      ["5 pictures: a crowd, IN MEMORY", 16, true, 5, true],
      ["40 pictures, 16 parts, 5 tints: a crowd", 16, true, 40, false],
      ["40 pictures: a crowd, IN MEMORY", 16, true, 40, true],
    ] as const)
      test(`${round}: ${name}`, ({ page }) => measure(page, name, parts, tinted, count, memory));
});
