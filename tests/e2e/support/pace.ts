/** The frames and the clock of the game, given by the test: no time of the machine counts. */
import type { Page } from "@playwright/test";
import { VIEWPORT, white } from "./tints.js";

const TINTS = ["#ff8800", "#00ff88", "#8800ff", "#88ff00"] as const;
/** `count` parts from `first`, each for `held` frames. Each part and colour is a file of 0.26 MB: 61 are 16 MB. */
export const parts = (count: number, first = 0, held = 2): readonly number[] =>
  Array.from({ length: count * held }, (_, frame) => first + Math.floor(frame / held));

/**
 * From now on, the game has a frame only when the test asks for one, and `rate` of them are a second for it. The files
 * that a frame asks are there at the next one.
 */
const pace = (page: Page, rate: number, mode: string) =>
  page.evaluateHandle(async ([fps, mode]) => {
    const { requestAnimationFrame: next } = window;
    const { getContext, toBlob } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply: (own, canvas, [kind]) => Reflect.apply(own, canvas, [kind, { willReadFrequently: true }]),
    });
    const { decode } = HTMLImageElement.prototype;
    const asked: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (call) => asked.push(call);
    // The frame that the game asked before comes, and it asks the next one here.
    let now = 0;
    for (let left = 2; left > 0; left -= 1) now = await new Promise<number>((done) => next(done));
    const real = performance.now.bind(performance);
    const spent: Record<string, number> = {};
    const add = (name: string, t: number) => void ((spent[name] = (spent[name] ?? 0) + real() - t), (spent[`${name}#`] = (spent[`${name}#`] ?? 0) + 1));
    const marks: number[] = [];
    Object.assign(globalThis, { spent, marks, add, real });
    const P: any = CanvasRenderingContext2D.prototype;
    for (const name of ["drawImage", "getImageData", "putImageData"]) {
      const own = P[name];
      P[name] = function (...given: any[]) {
        if (mode === "noput" && name === "putImageData") return;
        const t = real();
        try { return own.apply(this, given); } finally { add(name, t); }
      };
    }
    const width: any = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
    Object.defineProperty(HTMLCanvasElement.prototype, "width", { ...width, set(v: number) { const t = real(); width.set.call(this, v); add("width", t); } });
    performance.now = () => now;
    const [loop] = asked;
    let frames = 0;
    let made = 0;
    let waiting = 0;
    HTMLCanvasElement.prototype.toBlob = function (call, ...given) {
      made += 1;
      waiting += 1;
      toBlob.call(this, (blob) => {
        call(blob);
        waiting -= 1;
      }, ...given);
    };
    HTMLImageElement.prototype.decode = async function () {
      waiting += 1;
      await decode.call(this).finally(() => (waiting -= 1));
    };
    const { port1, port2 } = new MessageChannel();
    const turn = () =>
      new Promise<void>((done) => {
        port1.onmessage = () => done();
        port2.postMessage(0);
      });
    return {
      made: () => made,
      frame: async () => {
        now += 1000 / fps;
        const t0 = real();
        if (frames % 100 === 0) marks.push(Math.round(t0));
        for (const call of asked.splice(0)) call(now);
        // The frame is over when the game asks for the next one. The browser paints when it has a turn, which takes
        // 40 ms on a slow machine: it has one for each file, and one in ten frames to let go of the files.
        for (let left = 99; left > 0 && !asked.some((call) => call === loop); left -= 1) await null;
        frames += 1;
        add("loop", t0);
        const t1 = real();
        if (mode === "turns" || (mode !== "noturn" && frames % 10 === 0) || !asked.some((call) => call === loop)) await turn();
        add("turn", t1);
        const t2 = real();
        while (waiting > 0) await turn();
        add("files", t2);
      },
    };
  }, [rate, mode] as const);

export interface Act {
  /** The part of each frame, again and again. Each actor is `apart` frames later than the one before: 7. */
  readonly turn: readonly number[];
  readonly seconds: number;
  readonly apart?: number;
  /** So many actors do not move, from the first one. */
  readonly still?: number;
  readonly image?: Awaited<ReturnType<typeof white>>;
  /** `over` plays too: the actor of the modal scene, drawn like the first one. */
  readonly over?: boolean;
}

/**
 * Four actors, each in its colour: a slow machine takes 10 ms for each part that one paints. `play` gives the changes of way, the files made, and at the end the
 * actors that are soft, in a canvas: how many, and whether the first one and `over` are.
 */
export async function stage(page: Page, { rate = 30, mode = "" }: { rate?: number; mode?: string } = {}) {
  await page.setViewportSize(VIEWPORT);
  const image = await white(page);
  const game = await page.evaluateHandle(([file, tints, { frame, made }, fps]) => {
    const all = tints.map((_, i) => `a${i}`);
    for (const [i, name] of all.entries())
      globalThis.__images?.spawn(name, { image: file, frame: [0, 0, 256, 256], w: 40, tint: tints[i] }, [i * 44 - 200, 0]);
    const slots = () => [...document.querySelectorAll("[data-gwen-slot]")];
    const soft = (slot: Element | undefined) => !!slot?.querySelector("canvas");
    let at = 0;
    return async ({ turn, seconds, apart = 7, still = 0, image: other = file, over = false }: Act) => {
      const lookOf = (i: number) => ({ image: other, frame: [(turn[(at + i * apart) % turn.length] ?? 0) * 20, 0, 256, 256] }) as const;
      let changes = 0;
      const watch = new MutationObserver((seen) => void (changes += seen.filter(({ addedNodes }) => addedNodes.length > 0).length));
      for (const slot of slots()) if (slot.firstElementChild) watch.observe(slot.firstElementChild, { childList: true });
      const before = made();
      for (const last = at + Math.round(seconds * fps); at < last; at += 1) {
        const ts = (globalThis as any).real();
        for (const [i, name] of all.entries()) if (i >= still) globalThis.__images?.set(name, lookOf(i));
        if (over) globalThis.__images?.set("over", { ...lookOf(0), tint: tints[0] });
        (globalThis as any).add("set", ts);
        await frame();
      }
      watch.disconnect();
      return { changes, files: made() - before, soft: slots().filter(soft).length, first: soft(slots()[0]), over: soft(slots()[all.length]) };
    };
  }, [image, TINTS, await pace(page, rate, mode), rate] as const);
  return { play: (act: Act) => game.evaluate((run, one) => run(one), act) };
}
