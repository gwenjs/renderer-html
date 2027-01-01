// What `useTiles` says of a wrong map or picture, and who owns it (#149). The browsers' pixels are in tests/e2e.
// Real engine, real render host, real plugin. happy-dom has no canvas and no decoder: the two are given here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineActor, defineActorPool, useActor, useActorPool } from "#gwen/actor";
import type { TileGrid, TilesHandle, TilesLook } from "@gwenjs/schema";
import { useScenery, useTiles } from "../src/backdrop.js";
import { RENDERER_HTML_PLUGIN_NAME } from "../src/extension.js";
import { camera, closeSessions, openSession, turned } from "./support/host.js";
import { game, gate, settle } from "./support/navigation.js";

/** What was drawn on a canvas of the page since the last read, all the canvases, and what the browser gives. */
const screen = { draws: 0, last: [0, 0], all: new Set<HTMLCanvasElement>(), refuses: false, broken: false, file: (): Promise<void> => Promise.resolve() };
const nothing = (): void => {};

beforeEach(() => {
  Object.assign(screen, { draws: 0, all: new Set(), refuses: false, broken: false, file: () => Promise.resolve() });
  const contexts = new WeakMap<HTMLCanvasElement, object>();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      if (screen.refuses) return null;
      const known = contexts.get(this);
      if (known) return known;
      const drawImage = (_source: unknown, x: number, y: number): void => {
        if (screen.broken) throw new DOMException("The image is broken.", "InvalidStateError");
        if (!this.parentElement) return;
        screen.draws += 1;
        screen.last = [x, y];
      };
      const context = { canvas: this, drawImage, clearRect: nothing, save: nothing, restore: nothing, translate: nothing, rotate: nothing, scale: nothing };
      screen.all.add(this);
      contexts.set(this, context);
      return context;
    },
  });
  // The file of the tests has two tiles of 16 by 16.
  vi.spyOn(HTMLImageElement.prototype, "decode").mockImplementation(() => screen.file());
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(32);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(16);
});
afterEach(async () => {
  gate.closed = false;
  gate.free();
  await closeSessions();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "getContext");
  vi.restoreAllMocks();
});

const GRID: TileGrid = { tiles: [1, 2, 0, 1], mapWidthTiles: 2, mapHeightTiles: 2 };
const MAP: TilesLook = { grid: GRID, image: { kind: "image", key: "sheet", url: "/sheet.png" } };

async function play(first?: () => void, options: Parameters<typeof openSession>[0] = {}) {
  const { handle, container } = await openSession(options, true, 60, {}, first);
  const { engine } = handle;
  const errors: { code: string; message: string }[] = [];
  engine.errors.on(({ code, message }) => void errors.push({ code, message }));
  const maps: TilesHandle[] = [];
  const Map = defineActor((look: TilesLook) => void maps.push(useTiles(look)));
  await engine.use(Map.plugin);
  const spawn = (look: Partial<TilesLook> = {}) => engine.run(() => useActor(Map).spawn({ ...MAP, ...look }));
  const frame = () => handle.advance(1, 1 / 60);
  /** How many chunks the next picture that changes draws on the page. A `set` of nothing makes it change. */
  const drawn = async (): Promise<number> => {
    for (let i = 0; i < 3; i += 1) await settle();
    screen.draws = 0;
    for (const map of maps) map.set({});
    await frame();
    return screen.draws;
  };
  return { container, engine, errors, Map, maps, spawn, frame, drawn };
}

describe("a map of tiles", () => {
  it("with no owner, throws a context error that names useTiles", async () => {
    const { engine } = await play();
    const error = { code: "CORE:OUTSIDE_CLEANUP_CONTEXT", message: expect.stringContaining("useTiles") };
    expect(() => engine.run(() => useTiles(MAP))).toThrow(expect.objectContaining(error));
  });

  it("whose factory fails takes no other map off the screen", async () => {
    const { spawn, drawn } = await play();
    spawn();
    expect(await drawn()).toBe(1);
    // A game in JavaScript can forget the picture.
    expect(() => spawn(JSON.parse('{ "image": null }'))).toThrow();
    expect(await drawn()).toBe(1);
  });

  it.each([
    ["tileSizePx is 0", { ...GRID, tileSizePx: 0 }],
    ["tiles.length is 4", { ...GRID, mapWidthTiles: 3 }],
    ["column 1, row 0", { ...GRID, tiles: [1, -2, 0, 1] }],
  ])("in development, a wrong grid throws at the call and says: %s", async (said, grid) => {
    const { spawn, drawn } = await play();
    const error = { code: "RENDERER:TILES_INVALID", message: expect.stringContaining(said) };
    expect(() => spawn({ grid })).toThrow(expect.objectContaining(error));
    expect(await drawn()).toBe(0);
  });

  it.each([
    ["a tile above the picture", "column 0, row 1", { ...GRID, tiles: [1, 2, 9, 9] }],
    ["a part of a tile", "not a multiple", { ...GRID, tiles: [1, 1, 1, 1], tileSizePx: 10 }],
  ])("in development, %s is told once for each map, in two viewports, and its good tiles are drawn", async (_name, said, grid) => {
    const { engine, errors, spawn, drawn } = await play();
    engine.inject("viewportManager").set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
    spawn({ grid });
    expect([await drawn(), await drawn()]).toEqual([2, 2]);
    expect(errors).toEqual([{ code: "RENDERER:TILES_INVALID", message: expect.stringContaining(said) }]);
    spawn({ grid });
    expect(await drawn()).toBe(4);
    expect(errors).toHaveLength(2);
  });

  it("is hidden while its actor waits in the pool", async () => {
    const { engine, Map, drawn } = await play();
    const Pool = defineActorPool(Map, { size: 1 });
    await engine.use(Pool.plugin);
    const pool = engine.run(() => useActorPool(Pool));
    const id = pool.acquire(MAP);
    expect(await drawn()).toBe(1);
    pool.release(id);
    expect(await drawn()).toBe(0);
  });

  it("whose picture cannot be loaded is told once, whatever the number of maps", async () => {
    screen.file = () => Promise.reject(new Error("no such file"));
    const { errors, spawn, drawn } = await play();
    spawn();
    spawn();
    expect(await drawn()).toBe(0);
    expect(errors).toEqual([{ code: "RENDERER:IMAGE_LOAD_FAILED", message: expect.stringContaining('"/sheet.png"') }]);
  });

  it("that gets no canvas is told once, and a later `set` draws it. Its own fault is not told again", async () => {
    const { errors, spawn, drawn } = await play();
    screen.refuses = true;
    spawn({ grid: { ...GRID, tiles: [1, 2, 9, 9] } });
    expect([await drawn(), await drawn(), await drawn()]).toEqual([0, 0, 0]);
    const canvas = { code: "RENDERER:CANVAS_UNAVAILABLE", message: expect.stringContaining('"/sheet.png"') };
    expect(errors).toEqual([expect.objectContaining({ code: "RENDERER:TILES_INVALID" }), canvas]);
    screen.refuses = false;
    expect(await drawn()).toBe(1);
    expect(errors).toHaveLength(2);
  });

  it.each([
    ["no canvas for the screen", "RENDERER:CANVAS_UNAVAILABLE", "GwenError", "no canvas for the screen", () => (screen.refuses = true)],
    ["no canvas for the tiles", "RENDERER:CANVAS_UNAVAILABLE", "GwenError", "no canvas for the tiles", () => (screen.refuses = true)],
    ["a broken picture", "RENDERER:IMAGE_LOAD_FAILED", "InvalidStateError", "The image is broken", () => (screen.broken = true)],
  ])("that is refused for %s is told with the code %s and the error of the browser", async (_name, code, name, said, refuse) => {
    const { engine, spawn, drawn } = await play();
    const told: unknown[] = [];
    engine.errors.on(({ code: one, error }) => void told.push([one, error]));
    // For the tiles: the canvas of the screen is there, with another map.
    if (said.endsWith("tiles")) spawn({ grid: { ...GRID } });
    await drawn();
    refuse();
    spawn();
    await drawn();
    expect(told).toEqual([[code, expect.objectContaining({ name, message: expect.stringContaining(said) })]]);
  });

  it("is read at the call: what the game changes later in its objects is not seen", async () => {
    const { spawn, drawn } = await play();
    const [grid, at] = [{ ...GRID, tiles: [1, 1, 1, 1] }, [10, 20]] satisfies [object, [number, number]];
    spawn({ grid, at });
    grid.tiles.fill(0);
    at.fill(300);
    expect([await drawn(), ...screen.last]).toEqual([1, 410, 320]);
  });

  it("gives back every canvas when it ends, also the one of a camera that turns", async () => {
    const { engine, maps, spawn, drawn } = await play();
    engine.inject("cameraManager").set("main", turned(camera(0, 0), 0.5));
    const ids = [spawn(), spawn()];
    const held = (): number => [...screen.all].filter(({ width }) => width > 0).length;
    await drawn();
    // On the screen, turned, and a chunk for each.
    expect(held()).toBe(4);
    for (const [id, left] of [[ids[0], 3], [ids[1], 0]] as const) {
      maps.shift();
      engine.destroyEntity(id);
      await drawn();
      expect(held()).toBe(left);
    }
  });

  describe("after the browser has emptied its canvases", () => {
    /** happy-dom has no context: one that says when it is lost, as in Chromium. */
    beforeEach(() => vi.stubGlobal("CanvasRenderingContext2D", class { isContextLost(): void {} }));
    afterEach(() => void vi.unstubAllGlobals());
    /** The browser empties them, and can draw again. How many were told: the canvas of one pixel is of the watch. */
    const empty = (): number => {
      const watched = [...screen.all].filter(({ width, height }) => width === 1 && height === 1);
      for (const canvas of watched) canvas.dispatchEvent(new Event("contextrestored"));
      return watched.length;
    };
    const held = () => [...screen.all].filter(({ width }) => width > 1);

    it.each([["a map", 2], ["a picture that does not repeat", 1]] as const)("%s is drawn again with no `set`, on new canvases", async (name, count) => {
      const { container, engine, frame, spawn } = await play();
      const Sky = defineActor(() => void useScenery({ image: MAP.image }));
      await engine.use(Sky.plugin);
      if (name === "a map") spawn();
      else engine.run(() => useActor(Sky).spawn());
      const frames = async () => {
        for (let i = 0; i < 4; i += 1) {
          await settle();
          await frame();
        }
        return screen.draws;
      };
      expect(await frames()).toBe(1);
      const before = held();
      expect(before).toHaveLength(count);
      expect(empty()).toBe(1);
      expect(await frames()).toBe(2);
      expect(before.filter((canvas) => canvas.width > 0 || canvas.isConnected)).toEqual([]);
      expect(held()).toHaveLength(count);
      expect(container.querySelectorAll("canvas")).toHaveLength(1);
      expect(await frames(), "once for each loss").toBe(2);
    });

    it("is watched no more when the last one leaves, or when the renderer stops", async () => {
      const { engine, maps, spawn, drawn } = await play();
      const id = spawn();
      await drawn();
      maps.shift();
      engine.destroyEntity(id);
      await drawn();
      expect(empty()).toBe(0);
      spawn();
      await drawn();
      await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
      expect(empty()).toBe(0);
    });
  });

  it("has the pixels of the screen in a page that stretches the game: as many as its most stretched side", async () => {
    const size = { clientWidth: { value: 1600 }, clientHeight: { value: 300 } };
    const { container, spawn, drawn } = await play(() => void Object.defineProperties(document.body.lastElementChild, size));
    spawn();
    await drawn();
    const canvas = container.querySelector("canvas");
    expect([canvas?.width, canvas?.height]).toEqual([1600, 1200]);
  });

  it("has a canvas once there is a viewport", async () => {
    const { container, engine, spawn, drawn } = await play();
    const viewports = engine.inject("viewportManager");
    viewports.remove("main");
    spawn();
    const seen = [await drawn(), container.querySelectorAll("canvas").length];
    viewports.set("main", { x: 0, y: 0, width: 1, height: 1 });
    expect([...seen, await drawn(), container.querySelectorAll("canvas").length]).toEqual([0, 0, 1, 1]);
  });

  it("of the old level is back at once, with its looks, when the next one fails to enter", async () => {
    const { engine, nav, pictures } = await game({
      wait: ["onEnter", "cave"],
      also: (name) => void useTiles({ ...MAP, at: [name === "cave" ? 50 : 0, 0] }),
    });
    await pictures(2);
    // The camera of `meadow` is at 100, and the one of `cave` at 500.
    expect(screen.last).toEqual([300, 300]);
    const moving = nav.replace("cave").catch(() => "failed");
    await pictures(2);
    expect(screen.last).toEqual([300 + 50, 300]);
    gate.fail(new Error("no"));
    await settle();
    expect(screen.last).toEqual([300, 300]);
    expect(await moving).toBe("failed");
    expect(engine.state).toBe("running");
  });


  it("gives back every canvas when the renderer stops before its actor, and a later `set` takes none", async () => {
    const { engine, maps, spawn, drawn } = await play();
    const Hills = defineActor(() => void useScenery({ image: MAP.image, repeat: "x" }));
    await engine.use(Hills.plugin);
    spawn();
    engine.run(() => useActor(Hills).spawn());
    engine.inject("cameraManager").set("main", turned(camera(0, 0, 1), 1));
    await drawn();
    /** The ones of the screen, of the copies of the hills, of the chunk and of the camera that turns. */
    const wide = () => [...screen.all].filter(({ width }) => width > 0).length;
    expect(wide()).toBe(4);
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    expect(wide()).toBe(0);
    maps[0]?.set({ order: 1 });
    expect([await drawn(), wide()]).toEqual([0, 0]);
  });

  it.each(["x", "both"] as const)("whose picture comes after the end of the renderer takes no canvas: scenery with `repeat: %s`", async (repeat) => {
    let come = (): void => {};
    screen.file = () => new Promise((done) => (come = done));
    const { engine } = await play();
    const Hills = defineActor(() => {
      useScenery({ image: MAP.image, repeat });
      useTiles(MAP);
    });
    await engine.use(Hills.plugin);
    engine.run(() => useActor(Hills).spawn());
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    come();
    for (let i = 0; i < 3; i += 1) await settle();
    expect([...screen.all].filter(({ width }) => width > 0)).toEqual([]);
  });

  it("is in one viewport alone with the option viewportId", async () => {
    const { engine, spawn, drawn } = await play(undefined, { viewportId: "right" });
    const viewports = engine.inject("viewportManager");
    viewports.set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
    spawn();
    expect(await drawn()).toBe(1);
    viewports.remove("main");
    expect(await drawn()).toBe(1);
  });

  it("is not in the one of another game, and lives on when the other one stops", async () => {
    const [one, two] = [await play(), await play()];
    one.spawn();
    two.spawn();
    two.spawn();
    expect([await one.drawn(), await two.drawn()]).toEqual([1, 2]);
    await one.engine.stop();
    expect(await two.drawn()).toBe(2);
  });
});
