/** Not to merge (#156). One page of tinted animations, drawn in several ways, in turn on one machine. */
import { execFileSync } from "node:child_process";
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { apart, shot } from "./support/pixels.js";
import { settle, start, VIEWPORT, warm, white } from "./support/tints.js";

const TINTS = ["#ff8800", "#00ff88", "#8800ff", "#88ff00", "#0088ff"] as const;
const SECONDS = Number(process.env.SECONDS_EACH ?? 5);
const ROUNDS = Number(process.env.ROUNDS ?? 3);
const used = (what: string): number => {
  let sum = 0;
  for (const line of execFileSync("ps", ["-Ao", "time=,comm="], { encoding: "utf8" }).split("\n")) {
    const [, time, name] = /^\s*([\d:.]+)\s+(.*)$/.exec(line) ?? [];
    if (time && name?.includes("ms-playwright") && name.includes(what)) sum += time.split(":").reduce((all, one) => all * 60 + Number(one), 0);
  }
  return sum;
};
async function measure(page: Page, round: number, name: string, count: number) {
  const way = name.replace(/, \d+ looks$/, "");
  const many = Number(/(\d+) looks/.exec(name)?.[1] ?? 80) / 5;
  await page.evaluate((one) => { Reflect.set(globalThis, "__most", one === "files, 32 MB"); Object.assign(Reflect.get(globalThis, "__study"), { way: one }); }, way);
  const image = await white(page);
  const [web, gpu] = [used("WebContent"), used("WebKit.GPU")];
  const seen = await page.evaluate(
    async ([file, tints, actors, seconds, tinted, many]) => {
      const study: Record<string, number> = Reflect.get(globalThis, "__study");
      const { port1, port2 } = new MessageChannel();
      const names = Array.from({ length: actors }, (_, i) => `a${i}`);
      const lookOf = (frame: number, i: number) => ({ frame: [((Math.floor(frame / 2) + i * 3) % many) * 20, 0, 256, 256] as const, ...(tinted ? { tint: tints[i % tints.length] } : {}) });
      for (const [i, one] of names.entries()) globalThis.__images?.spawn(one, { image: file, w: 40, ...lookOf(0, i) }, [(i % 10) * 44 - 200, Math.floor(i / 10) * 44 - 100]);
      let frame = 0;
      let out = { work: [0], frames: 0, steps: "", canvases: 0 };
      for (const length of [2, seconds]) {
        const work: number[] = [];
        const steps = ["read", "size", "multiply", "put", "draw", "paints", "reads", "made"];
        for (const key of steps) study[key] = 0;
        let frames = 0;
        const end = performance.now() + length * 1000;
        while (performance.now() < end) {
          const from = performance.now();
          frame += 1;
          frames += 1;
          if (frame % 2 === 0) for (const [i, one] of names.entries()) globalThis.__images?.set(one, lookOf(frame, i));
          await new Promise<void>((done) => { port1.onmessage = () => done(); port2.postMessage(0); });
          // Only the frames that change the parts.
          if (frame % 2 === 0) work.push(performance.now() - from);
          await new Promise(requestAnimationFrame);
        }
        out = { work, frames, steps: steps.map((key) => `${key} ${((study[key] ?? 0) / work.length).toFixed(2)}`).join(" "), canvases: document.querySelectorAll("[data-gwen-slot] canvas").length };
      }
      return out;
    },
    [image, TINTS, count, SECONDS, way !== "no tint", many] as const,
  );
  const all = seen.work.sort((a, b) => a - b);
  const at = (part: number) => all[Math.min(all.length - 1, Math.floor(all.length * part))]?.toFixed(1);
  const load = execFileSync("sysctl", ["-n", "vm.loadavg"], { encoding: "utf8" }).trim();
  process.stdout.write(`CROWD | ${round} | ${count} | ${name} | fps ${(seen.frames / SECONDS).toFixed(1)} | p50 ${at(0.5)} | p95 ${at(0.95)} | ${seen.steps} | canvases ${seen.canvases} | page ${(((used("WebContent") - web) / (SECONDS + 2)) * 100).toFixed(0)} % card ${(((used("WebKit.GPU") - gpu) / (SECONDS + 2)) * 100).toFixed(0)} % | load ${load}\n`);
}
const WAYS = ["now", "no size", "no multiply", "no put", "table", "pixels kept", "canvases kept", "now, 160 looks", "table, 160 looks", "canvases kept, 160 looks", "kept + table", "kept + table, 160 looks", "card multiplies", "files, 32 MB", "no tint"];
test.describe("one page", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  test.describe.configure({ mode: "serial" });
  test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
  test.beforeEach(({ page, baseURL }) => start(page, baseURL));
  for (let round = 1; round <= ROUNDS; round += 1)
    for (const way of WAYS) test(`${round}: ${way}`, ({ page }) => { test.setTimeout(120_000); return measure(page, round, way, 40); });
  for (const way of ["now", "table", "canvases kept", "kept + table"]) test(`5 pictures: ${way}`, ({ page }) => measure(page, 1, way, 5));
  // The same pixels? A picture that is enlarged and turned, then one that is half clear.
  for (const key of ["solid", "soft"] as const)
    test(`pixels ${key}`, async ({ page }) => {
      const screens: string[] = [];
      for (const way of ["now", "no size", "table", "pixels kept", "canvases kept", "kept + table", "card multiplies"]) {
        await page.evaluate((one) => void Object.assign(Reflect.get(globalThis, "__study"), { way: one }), way);
        const look = { image: { kind: "image", key, url: `/${key}.png` }, frame: [16, 16, 32, 32], w: 96, tint: "#ff8800" } as const;
        const end = await page.evaluateHandle((one) => globalThis.__images?.spawn("hero", one, [0, 0], 1, Math.PI / 6), look);
        await settle(page, 5);
        screens.push(await shot(page));
        const [first = ""] = screens;
        const { max, pixels } = await apart(page, screens.at(-1) ?? "", first);
        process.stdout.write(`PIXELS | ${key} | ${way} | max ${max} | pixels ${pixels}\n`);
        await end.evaluate((stop) => stop?.());
        await settle(page);
      }
    });
});
