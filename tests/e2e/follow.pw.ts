/** A followed element is never drawn away from its actor (#56). Real build, real Chromium, frame by frame. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type {} from "../../fixtures/app-hold/src/plugins/lab.js";

const FOLLOW = "http://127.0.0.1:4184/";
const VIEWPORT = { width: 1280, height: 720 };

declare global {
  interface Window {
    __frame?: (ms: number) => Promise<void>;
    __pending?: () => number;
  }
}

/** Own the display clock: one `requestAnimationFrame` round per `__frame(ms)`, nothing in between. */
async function ownTheClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let now = 1000;
    let id = 0;
    const callbacks = new Map<number, FrameRequestCallback>();
    window.requestAnimationFrame = (callback) => {
      id += 1;
      callbacks.set(id, callback);
      return id;
    };
    window.cancelAnimationFrame = (handle) => {
      callbacks.delete(handle);
    };
    performance.now = () => now;
    const settle = (): Promise<void> =>
      new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(0);
      });
    window.__frame = async (ms) => {
      now += ms;
      const due = [...callbacks.values()];
      callbacks.clear();
      for (const callback of due) callback(now);
      await settle();
      await settle();
    };
    window.__pending = () => callbacks.size;
  });
}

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
