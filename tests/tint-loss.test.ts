// A tint that Safari draws on a canvas, after the browser has emptied the canvases of the page (#159). The pixels are in
// tests/e2e. Real engine, real renderer. happy-dom has no canvas, no decoder and no WebGL: the three are given here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineActor, useActor } from "#gwen/actor";
import { onEnter } from "#gwen/scene";
import type { ImageLook, VisualHandle } from "@gwenjs/schema";
import { useImage } from "../src/visual.js";
import { closeSessions, openSession } from "./support/host.js";
import { game, gate, settle } from "./support/navigation.js";

/** What each canvas shows: the first pixel of what was put on it. */
const shown = new Map<HTMLCanvasElement, string>();
/** What the browser gives: no canvas at all when it `refuses`. */
const browser = { refuses: false };
/** The WebGL contexts that the page asked for. `live`: not given back. */
const cards: { canvas: HTMLCanvasElement; live: boolean }[] = [];
const live = (): number => cards.filter((card) => card.live).length;

beforeEach(() => {
  shown.clear();
  cards.length = 0;
  browser.refuses = false;
  vi.stubGlobal("navigator", Object.create(navigator, { vendor: { value: "Apple Computer, Inc." } }));
  // With no `isContextLost`, as in WebKit: only WebGL says a loss there.
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement, type: string) {
      if (type === "webgl") {
        const card = { canvas: this, live: true };
        cards.push(card);
        return { getExtension: () => ({ loseContext: () => void (card.live = false) }) };
      }
      if (browser.refuses) return null;
      return {
        canvas: this,
        drawImage: () => undefined,
        getImageData: () => ({ data: new Uint8ClampedArray([100, 200, 100, 255]) }),
        putImageData: ({ data }: ImageData) => void shown.set(this, Array.from(data).join()),
      };
    },
  });
  vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue();
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(8);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(8);
});
afterEach(async () => {
  gate.closed = false;
  gate.free();
  await closeSessions();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "getContext");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The browser empties every canvas. `back`: it can draw again. */
function lose(back = true): void {
  shown.clear();
  for (const { canvas } of cards.filter((card) => card.live)) {
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    if (back) canvas.dispatchEvent(new Event("webglcontextrestored"));
  }
}

const LOOK: ImageLook = { image: { kind: "image", key: "hero", url: "/hero.png" }, tint: "#ff0000" };
const RED = "100,0,0,255";
/** The canvases of the pictures, in the order of the page. */
const canvasesIn = (container: HTMLElement) => [...container.querySelectorAll<HTMLCanvasElement>("[data-gwen-slot] canvas")];

async function play() {
  const { handle, container } = await openSession({}, true, 60);
  const { engine } = handle;
  const pictures: VisualHandle<ImageLook>[] = [];
  const Picture = defineActor((look: ImageLook) => void pictures.push(useImage(look)));
  await engine.use(Picture.plugin);
  const frames = async () => {
    for (let i = 0; i < 4; i += 1) {
      await settle();
      await handle.advance(1, 1 / 60);
    }
  };
  const spawn = async (look: Partial<ImageLook> = {}) => {
    const id = engine.run(() => useActor(Picture).spawn({ ...LOOK, ...look }));
    await frames();
    return id;
  };
  const canvases = () => canvasesIn(container);
  return { container, engine, pictures, frames, spawn, canvases, colours: () => canvases().map((one) => shown.get(one)) };
}

describe("a tint on a canvas", () => {
  it.each([["smooth", {}], ["pixelated", { pixelated: true }], ["hidden", { visible: false }]] as const)("that is %s is painted again at each loss, on a new canvas in the same place", async (_name, look) => {
    const { spawn, canvases, colours, frames } = await play();
    await spawn(look);
    const places = () => canvases().map((one) => [one.style.cssText, one.width, one.height, [...(one.parentElement?.children ?? [])].indexOf(one)]);
    const before = places();
    expect(before).toHaveLength(1);
    expect(colours()).toEqual([RED]);
    for (const loss of [1, 2]) {
      const old = canvases();
      lose();
      expect(colours(), `after ${loss} losses, with no frame`).toEqual([RED]);
      expect(places()).toEqual(before);
      expect(canvases()).not.toContain(old[0]);
      expect(old.map(({ width }) => width), "its memory is given back").toEqual([0]);
      await frames();
      expect(colours()).toEqual([RED]);
    }
  });

  it("of a scene that sleeps is painted again at the loss, and is there when the scene wakes", async () => {
    const Picture = defineActor((look: ImageLook) => void useImage(look));
    const { session, nav, pictures } = await game({
      scenes: { meadow: { keepAlive: true } },
      also(name) {
        const actors = useActor(Picture);
        let made = false; // `onEnter` runs again when the scene wakes.
        if (name === "meadow") onEnter(() => void (made ||= actors.spawn(LOOK) !== undefined));
      },
    });
    gate.closed = false;
    await pictures(4);
    const slot = () => canvasesIn(session.container)[0]?.closest<HTMLElement>("[data-gwen-slot]");
    const seen = () => [slot()?.style.display === "none" || slot()?.hidden || slot()?.style.visibility === "hidden", ...canvasesIn(session.container).map((one) => shown.get(one))];
    expect(seen()).toEqual([false, RED]);
    const going = nav.push("cave");
    await pictures(4);
    await going;
    expect(seen()).toEqual([true, RED]);
    lose();
    expect(seen()).toEqual([true, RED]);
    const coming = nav.back();
    await pictures(4);
    await coming;
    expect(seen()).toEqual([false, RED]);
  });

  it("takes a filter when the browser gives no canvas after the loss", async () => {
    const { container, spawn, canvases, frames } = await play();
    await spawn();
    browser.refuses = true;
    lose();
    await frames();
    expect([canvases().length, container.querySelectorAll("feColorMatrix").length, live()]).toEqual([0, 1, 0]);
  });

  it("takes another colour after a loss, and is still placed with its picture", async () => {
    const { spawn, pictures, canvases, colours } = await play();
    await spawn({ frame: [2, 2, 4, 4], pixelated: true });
    const place = canvases()[0]?.style.transform;
    expect(place).toMatch(/^translate/);
    lose();
    pictures[0]?.set({ tint: "#00ff00", frame: [3, 2, 4, 4] });
    expect(colours()).toEqual(["0,200,0,255"]);
    pictures[0]?.set({ frame: [0, 0, 4, 4] });
    expect(canvases()[0]?.style.transform).not.toBe(place);
  });

  it("asks for one WebGL context, whatever the number of pictures, and for another one when the browser dropped it", async () => {
    const { spawn, colours } = await play();
    await spawn();
    await spawn();
    await spawn();
    expect([cards.length, live()]).toEqual([1, 1]);
    // Dropped for lack of room: it never returns.
    for (const card of cards) {
      card.canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
      card.live = false;
    }
    await spawn();
    expect([cards.length, live()]).toEqual([2, 1]);
    lose();
    expect(colours()).toEqual([RED, RED, RED, RED]);
  });

  it("asks for no WebGL context without a tint, and gives its own back with its last picture", async () => {
    const { engine, spawn, pictures, frames } = await play();
    await spawn({ tint: undefined });
    expect(cards.length).toBe(0);
    const id = await spawn();
    pictures[0]?.set({ tint: "#00ff00" });
    expect(live()).toBe(1);
    engine.destroyEntity(id);
    await frames();
    expect(live()).toBe(1);
    pictures[0]?.set({ tint: undefined });
    expect(live()).toBe(0);
  });
});
