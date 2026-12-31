import { test } from "@playwright/test";
import { parts, stage } from "./support/pace.js";
import { start, VIEWPORT, warm } from "./support/tints.js";
test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
for (const mode of ["alone", "", "noput", "turns", "noturn", "hidden", "nobar"])
  test(`mode ${mode}`, async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    if (mode !== "alone") await new Promise((done) => setTimeout(done, 100));
    const begin = Date.now();
    await start(page, baseURL);
    const opened = Date.now() - begin;
    if (mode === "hidden") await page.addStyleTag({ content: "[data-gwen-slot]{display:none!important}" });
    const { play } = await stage(page, { mode });
    const staged = Date.now() - begin;
    const walk = (times: number) => Array.from({ length: times }, () => parts(4, 20)).flat();
    const act = { turn: [...walk(8), ...parts(16), ...walk(22)], apart: 10 } as const;
    const one = await play({ ...act, seconds: 12.5 });
    const two = await play({ ...act, seconds: 9 });
    const [spent, marks] = await page.evaluate(() => [Reflect.get(globalThis, "spent"), Reflect.get(globalThis, "marks")]);
    const round = Object.fromEntries(Object.entries(spent as Record<string, number>).map(([k, v]) => [k, Math.round(v)]));
    console.log("PROFILE", JSON.stringify({ mode, worker: test.info().parallelIndex, opened, staged, all: Date.now() - begin, one, two, round, marks: (marks as number[]).map((m, i, a) => (i ? m - (a[i - 1] ?? 0) : 0)) }));
  });
