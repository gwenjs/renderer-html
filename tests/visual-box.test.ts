// `./visual`: `useBox`, the box of `#gwen/visual` (#62). What Chromium paints is in tests/e2e/visual.pw.ts.
// Real engine and real WASM, real render host, real plugin, real pools and scenes (happy-dom).
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, Types, withCleanup } from "#gwen/core";
import { defineActor, defineActorPool, definePrefab, useActor, useActorPool, useEntityId } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { getCurrentScope } from "@gwenjs/kit";
import { hotReplaceActor, startScenes } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import type { EntityId } from "@gwenjs/schema";
import { preloadImage, useBox, useImage } from "../src/visual.js";
import type { HexColor } from "../src/visual.js";
import { useHTML } from "../src/composables/use-html.js";
import { RENDERER_HTML_PLUGIN_NAME } from "../src/extension.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import { closeSessions, LAYERS, openSession, painted } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const STEP = 1 / 60;
const SIZE = { w: 10, h: 10 } as const;
const FILE = { kind: "image", key: "file", url: "data:image/png;base64," } as const;
const FULL = { x: 0, y: 0, width: 1, height: 1 };
type Box = ReturnType<typeof useBox>;

/** The color of every box that shows, from the back to the front. */
function shown({ container }: Session): string[] {
  return [...container.querySelectorAll<HTMLElement>('[data-gwen-layer$="gwen:visual"] [data-gwen-slot]')]
    .filter(({ style, hidden }) => !hidden && style.display !== "none" && style.visibility !== "hidden")
    .map((slot) => (slot.firstElementChild instanceof HTMLElement ? slot.firstElementChild.style.background : "empty"));
}

/** Spawns one actor whose factory is `draw`. Returns its entity and what ends it. */
async function spawn<Drawn>(session: Session, draw: () => Drawn) {
  const made: { id: EntityId; drawn: Drawn }[] = [];
  const Actor = defineActor(() => {
    made.push({ id: useEntityId(), drawn: draw() });
  });
  const { engine } = session.handle;
  await engine.use(Actor.plugin);
  engine.run(() => withCleanup(() => useActor(Actor).spawn({ at: [0, 0] })));
  const [first] = made;
  if (first === undefined) throw new Error("the actor did not run");
  return { ...first, despawn: () => engine.run(() => withCleanup(() => useActor(Actor).despawn(first.id))) };
}

describe("the order of the boxes", () => {
  it("a higher order is in front, 0.5 is between 0 and 1, and the default is 0", async () => {
    const session = await openSession();
    for (const [color, order] of [["#100", 1], ["#200", -1], ["#300", 0.5], ["#400", 0], ["#500", undefined]] as const)
      await spawn(session, () => useBox({ ...SIZE, color, ...(order === undefined ? {} : { order }) }));
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#200", "#400", "#500", "#300", "#100"]);
  });

  it("at the same order the box made last is in front, also after a set brings an older one there", async () => {
    const session = await openSession();
    const { drawn: old } = await spawn(session, () => useBox({ ...SIZE, color: "#100", order: 5 }));
    await spawn(session, () => useBox({ ...SIZE, color: "#200", order: 1 }));
    await spawn(session, () => useBox({ ...SIZE, color: "#300", order: 2 }));
    await session.handle.advance(2, STEP);
    const seen = [shown(session)];
    for (const order of [1, 2, 3, -1]) {
      old.set({ order });
      await session.handle.advance(1, STEP);
      seen.push(shown(session));
    }
    expect(seen.map((colors) => colors.join(" "))).toEqual([
      "#200 #300 #100",
      "#100 #200 #300",
      "#200 #100 #300",
      "#200 #300 #100",
      "#100 #200 #300",
    ]);
  });

  it("the page is written only when a box passes another one, and once", async () => {
    const session = await openSession();
    const boxes: Box[] = [];
    for (const [order, color] of (["#100", "#200", "#300"] as const).entries())
      boxes.push((await spawn(session, () => useBox({ ...SIZE, color, order }))).drawn);
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100", "#200", "#300"]);
    const list = session.container.querySelector('[data-gwen-layer$="gwen:visual"]')?.firstElementChild;
    if (!list) throw new Error("no layer");
    let writes = 0;
    // The list itself holds the camera, written on every picture.
    const observer = new MutationObserver((records) => {
      writes += records.filter(({ type, target }) => type === "childList" || target !== list).length;
    });
    observer.observe(list, { childList: true, attributes: true, subtree: true });
    const moves = async (work: () => unknown): Promise<number> => {
      writes = 0;
      work();
      await session.handle.advance(2, STEP);
      await new Promise((resolve) => setTimeout(resolve, 0));
      return writes;
    };
    try {
      expect(await moves(() => {})).toBe(0);
      // The three go up together: each one passes the next, which passes it back in the same picture.
      expect(await moves(() => boxes.forEach((box, order) => box.set({ order: order + 10 })))).toBe(0);
      // One element that moves is two records: it is taken away, then put back.
      expect(await moves(() => boxes[0]?.set({ order: 11.5 }))).toBe(2);
      expect(shown(session)).toEqual(["#200", "#100", "#300"]);
      expect(await moves(() => boxes[2]?.set({ order: -1 }))).toBe(2);
      expect(shown(session)).toEqual(["#300", "#200", "#100"]);
    } finally {
      observer.disconnect();
    }
  });
});

/** A session, what the renderer said, and how many writes it said it lost: made in a layer whose viewport is gone. */
async function logging() {
  const logged: string[] = [];
  const session = await openSession({}, true, undefined, {
    logger: { providers: [{ handle: ({ message }) => void logged.push(message) }], minLevel: "warn" },
  });
  // Core warns when a phase of a frame is slow: that depends on the machine, not on the renderer.
  return { session, said: () => logged.filter((message) => !message.includes("frame budget")), lost: () => logged.filter((message) => message.includes("suspended layer")).length };
}

describe("the life of a box", () => {
  it("it goes away with its actor, and a set made later draws nothing", async () => {
    const session = await openSession();
    const { drawn, despawn } = await spawn(session, () => useBox({ ...SIZE, color: "#100", order: 1 }));
    await spawn(session, () => useBox({ ...SIZE, color: "#200", order: 5 }));
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100", "#200"]);
    despawn();
    await session.handle.advance(2, STEP);
    drawn.set({ order: 3, color: "#300", visible: true });
    await spawn(session, () => useBox({ ...SIZE, color: "#400", order: 0 }));
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#400", "#200"]);
  });

  it("two boxes of one actor, and two actors of one name, have each their element", async () => {
    const session = await openSession();
    const Twin = defineActor(() => {
      useBox({ ...SIZE, color: "#100" });
      useBox({ ...SIZE, color: "#200" });
    });
    await session.handle.engine.use(Twin.plugin);
    session.handle.engine.run(() =>
      withCleanup(() => {
        const twins = useActor(Twin);
        twins.spawn();
        twins.spawn();
      }),
    );
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100", "#200", "#100", "#200"]);
  });

  it("an actor with no transform is drawn at (0, 0) of the world, straight", async () => {
    const session = await openSession();
    const Still = defineActor(() => useBox({ ...SIZE, color: "#100" }));
    await session.handle.engine.use(Still.plugin);
    session.handle.engine.run(() => withCleanup(() => useActor(Still).spawn()));
    await session.handle.advance(3, STEP);
    expect(shown(session)).toEqual(["#100"]);
    expect(session.container.querySelector<HTMLElement>("[data-gwen-slot]")?.style.transform).toBe("");
  });

  it("set changes the fields it is given, and visible: false hides the box", async () => {
    const session = await openSession();
    const { drawn: box } = await spawn(session, () => useBox({ w: 10, h: 20, color: "#100", opacity: 0.5, round: true }));
    await session.handle.advance(2, STEP);
    const el = session.container.querySelector<HTMLElement>("[data-gwen-slot] > div");
    const look = () => [el?.style.transform, el?.style.background, el?.style.opacity, el?.style.borderRadius];
    box.set({ w: 30 });
    expect(look()).toEqual(["scale(30, 20) translate(-0.5px, -0.5px)", "#100", "0.5", "50%"]);
    box.set({ anchor: [0, 1], color: "#200", opacity: 1, round: false });
    expect(look()).toEqual(["scale(30, 20) translate(0px, -1px)", "#200", "1", ""]);
    box.set({ visible: false });
    expect(shown(session)).toEqual([]);
    box.set({ w: 5 });
    expect(shown(session)).toEqual([]);
    box.set({ visible: true });
    expect(shown(session)).toEqual(["#200"]);
  });

  it("two engines on one page hold each their boxes", async () => {
    const [left, right] = [await openSession(), await openSession()];
    await spawn(left, () => useBox({ ...SIZE, color: "#100" }));
    await spawn(right, () => useBox({ ...SIZE, color: "#200" }));
    await left.handle.advance(2, STEP);
    await right.handle.advance(2, STEP);
    expect([shown(left), shown(right)]).toEqual([["#100"], ["#200"]]);
  });

  it("a viewport that goes away and comes back shows the boxes again, in their order, at their actor", async () => {
    const { session, lost } = await logging();
    await spawn(session, () => useBox({ ...SIZE, color: "#100", order: 1 }));
    const { drawn: moved } = await spawn(session, () => useBox({ ...SIZE, color: "#200", order: 2 }));
    await session.handle.advance(2, STEP);
    const viewports = session.handle.engine.inject("viewportManager");
    viewports.remove("main");
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual([]);
    // Nothing is written to the lost elements, so the renderer has nothing to say about them.
    expect(lost()).toBe(0);
    moved.set({ order: 0 });
    await spawn(session, () => useBox({ ...SIZE, color: "#300", order: 0.5 }));
    viewports.set("main", FULL);
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#200", "#300", "#100"]);
    const slot = session.container.querySelector<HTMLElement>("[data-gwen-slot]");
    expect(slot?.style.transform).toBe("translate(0px, 0px)");
  });

  it("a viewport that goes away and comes back before the first picture of the box shows it", async () => {
    const session = await openSession();
    await session.handle.advance(1, STEP);
    await spawn(session, () => useBox({ ...SIZE, color: "#100" }));
    const viewports = session.handle.engine.inject("viewportManager");
    viewports.remove("main");
    viewports.set("main", FULL);
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100"]);
  });

  it("a viewport that goes away and comes back while the engine starts shows the box", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await spawn(session, () => useBox({ ...SIZE, color: "#100" }));
    engine.hooks.hook("engine:init", () => {
      engine.inject("viewportManager").remove("main");
      engine.inject("viewportManager").set("main", FULL);
    });
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100"]);
  });

  it("made in engine:init between the render host and the renderer, it survives a viewport that comes back", async () => {
    const session = await openSession({}, false);
    const { engine } = session.handle;
    await engine.use(RenderHostPlugin({ container: session.container }));
    await engine.use(ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 800, height: 600 }) }));
    const Early = defineActor(() => void useBox({ ...SIZE, color: "#100" }));
    await engine.use(Early.plugin);
    engine.hooks.hook("engine:init", () => {
      engine.run(() => withCleanup(() => useActor(Early).spawn({ at: [0, 0] })));
    });
    await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100"]);
    engine.inject("viewportManager").remove("main");
    engine.inject("viewportManager").set("main", FULL);
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100"]);
  });

  it("made before its viewport goes away, it waits for it, and no write is lost", async () => {
    const { session, lost } = await logging();
    await session.handle.advance(1, STEP);
    await spawn(session, () => useBox({ ...SIZE, color: "#100" }));
    const viewports = session.handle.engine.inject("viewportManager");
    viewports.remove("main");
    await session.handle.advance(2, STEP);
    expect(lost()).toBe(0);
    viewports.set("main", FULL);
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100"]);
  });

  it("a renderer that is replaced lets go of its boxes, and the next one draws its own", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    const { drawn: old } = await spawn(session, () => useBox({ ...SIZE, color: "#100", order: 1 }));
    await spawn(session, () => useBox({ ...SIZE, color: "#200", order: 2 }));
    await session.handle.advance(2, STEP);
    const list = session.container.querySelector('[data-gwen-layer$="gwen:visual"]')?.firstElementChild;
    const slots = [...(list?.children ?? [])];
    expect(slots.length).toBe(2);
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    await spawn(session, () => useBox({ ...SIZE, color: "#300" }));
    old.set({ order: 3 });
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#300"]);
    expect([...(list?.children ?? [])].map((slot) => slots.indexOf(slot))).toEqual([0, 1]);
  });

  it("a viewport that comes back is not for the boxes of a renderer that was replaced", async () => {
    const { session, lost } = await logging();
    const { engine } = session.handle;
    await spawn(session, () => useBox({ ...SIZE, color: "#100" }));
    await session.handle.advance(2, STEP);
    engine.inject("viewportManager").remove("main");
    expect(shown(session)).toEqual([]);
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    engine.inject("viewportManager").set("main", FULL);
    expect(lost()).toBe(0);
  });

  it("a file that arrives when its actor is gone writes nothing, so nothing is said", async () => {
    // The page of the unit tests has no decoder: the file arrives when the test says it.
    let arrive = (): void => {};
    const file = new Promise<void>((done) => (arrive = done));
    const decode = vi.spyOn(HTMLImageElement.prototype, "decode").mockReturnValue(file);
    try {
      const { session, said } = await logging();
      const { despawn } = await spawn(session, () => useImage({ image: { ...FILE, url: "/hero.png" } }));
      await session.handle.advance(2, STEP);
      despawn();
      await session.handle.advance(2, STEP);
      const before = [...said()];
      arrive();
      await session.handle.advance(2, STEP);
      expect(said()).toEqual(before);
    } finally {
      decode.mockRestore();
    }
  });

  it("outside the factory of an actor, the error names the function", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    expect(() => engine.run(() => useBox({ ...SIZE, color: "#100" }))).toThrow(/useBox/);
    expect(() => engine.run(() => useImage({ image: FILE }))).toThrow(/useImage/);
    expect(() => preloadImage(FILE)).toThrow(/preloadImage/);
  });

  it("a colour that is not one throws in development, at the start and on a set, and changes nothing", async () => {
    const session = await openSession();
    const wrong: HexColor = "#12";
    const invalid = expect.objectContaining({ code: "RENDERER:COLOR_INVALID" });
    const { drawn } = await spawn(session, () => {
      expect(() => useBox({ ...SIZE, color: wrong })).toThrow(invalid);
      expect(() => useImage({ image: FILE, tint: wrong })).toThrow(invalid);
      return { box: useBox({ ...SIZE, color: "#100" }), image: useImage({ image: FILE, order: 1 }) };
    });
    expect(() => drawn.box.set({ color: wrong })).toThrow(invalid);
    expect(() => drawn.image.set({ tint: wrong })).toThrow(invalid);
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual(["#100", ""]);
  });
});

/** A level with a pooled shot, and a scene to push above it. */
async function level(above: { overlay: "modal" } | Record<never, never>) {
  const session = await openSession({}, true, undefined, { scenes: true });
  await session.handle.advance(1, STEP);
  const Tag = defineComponent({ name: "Tag", schema: { on: Types.bool } });
  const Shot = defineActor("Shot", definePrefab([Tag]), () => {
    useBox({ ...SIZE, color: "#100" });
  });
  const Shots = defineActorPool(Shot, { size: 1 });
  const held: { pool?: { acquire(): EntityId; release(id: EntityId): void }; shot?: EntityId } = {};
  const Level = defineScene("Level", () => {
    const pool = useActorPool(Shots);
    held.pool = pool;
    onEnter(() => void (held.shot ??= pool.acquire()));
  }, { keepAlive: true });
  const Above = defineScene("Above", () => {}, above);
  await startScenes(
    session.handle.engine,
    (registry) => {
      registry.register(Level);
      registry.register(Above);
    },
    "Level",
  );
  const { pool, shot } = held;
  if (pool === undefined || shot === undefined) throw new Error("Level did not run");
  const nav = session.handle.engine.run(() => useScenes());
  return { session, nav, pool, shot, Shot, after: async () => (await session.handle.advance(2, STEP), shown(session)) };
}

describe("a box whose actor does not run", () => {
  it("is not drawn while the actor waits in its pool, and is drawn in the next life", async () => {
    const { pool, shot, after } = await level({ overlay: "modal" });
    expect(await after()).toEqual(["#100"]);
    pool.release(shot);
    expect(await after()).toEqual([]);
    expect(pool.acquire()).toBe(shot);
    expect(await after()).toEqual(["#100"]);
  });

  it("is drawn under a modal scene, but not when its actor is in the pool", async () => {
    const { nav, pool, shot, after } = await level({ overlay: "modal" });
    await nav.push("Above");
    expect(await after()).toEqual(["#100"]);
    pool.release(shot);
    expect(await after()).toEqual([]);
    await nav.back();
    expect(await after()).toEqual([]);
    pool.acquire();
    await nav.push("Above");
    expect(await after()).toEqual(["#100"]);
    pool.release(shot);
    await after();
    pool.acquire();
    expect(await after()).toEqual(["#100"]);
  });

  it("is not drawn while the game pauses the scope of the actor", async () => {
    const session = await openSession();
    const { drawn: scope } = await spawn(session, () => {
      useBox({ ...SIZE, color: "#100" });
      return getCurrentScope();
    });
    const seen: string[][] = [];
    for (const change of [() => {}, () => scope?.pause(), () => scope?.resume()]) {
      change();
      await session.handle.advance(2, STEP);
      seen.push(shown(session));
    }
    expect(seen).toEqual([["#100"], [], ["#100"]]);
  });

  it("is not drawn when its code is replaced in dev while the game pauses its scope", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    const scopes: ReturnType<typeof getCurrentScope>[] = [];
    const paused = (color: "#100" | "#200") =>
      defineActor("Paused", definePrefab([]), () => {
        scopes.push(getCurrentScope());
        useBox({ ...SIZE, color });
      });
    const Old = paused("#100");
    await engine.use(Old.plugin);
    engine.run(() => withCleanup(() => useActor(Old).spawn({ at: [0, 0] })));
    scopes[0]?.pause();
    expect(await hotReplaceActor(Old, paused("#200"))).toMatchObject({ count: 1 });
    await session.handle.advance(2, STEP);
    expect(shown(session)).toEqual([]);
    scopes[1]?.resume();
    expect(shown(session)).toEqual(["#200"]);
  });

  it("released before the modal scene opens, it stays away", async () => {
    const { nav, pool, shot, after } = await level({ overlay: "modal" });
    expect(await after()).toEqual(["#100"]);
    pool.release(shot);
    await after();
    await nav.push("Above");
    expect(await after()).toEqual([]);
  });

  it.each(["alone", "under a modal scene"])("is not drawn when its code is replaced in dev while the actor waits in its pool, %s", async (where) => {
    const { nav, pool, shot, Shot, after } = await level({ overlay: "modal" });
    pool.release(shot);
    if (where !== "alone") await nav.push("Above");
    expect(await after()).toEqual([]);
    const Next = defineActor("Shot", definePrefab([]), () => void useBox({ ...SIZE, color: "#200" }));
    expect(await hotReplaceActor(Shot, Next)).toMatchObject({ status: "applied", count: 1 });
    expect(await after()).toEqual([]);
    pool.acquire();
    expect(await after()).toEqual(["#200"]);
  });

  it("is not drawn while its scene sleeps, and is drawn when the scene wakes", async () => {
    const { nav, after } = await level({});
    await nav.push("Above");
    expect(await after()).toEqual([]);
    await nav.back();
    expect(await after()).toEqual(["#100"]);
  });
});

describe("the layer of the boxes", () => {
  it("belongs to the renderer: over a layer of order 0 of the game, under one of order 1, and it takes no click", async () => {
    const session = await openSession({ layers: { back: { order: 0 }, main: { order: 1 } } });
    await spawn(session, () => {
      useBox({ ...SIZE, color: "#100" });
      useHTML("main", "ui").mount("<b>ui</b>");
    });
    await session.handle.advance(2, STEP);
    expect(painted(session)).toEqual(["back", "gwen:visual", "main"]);
    const layers = [...session.container.querySelectorAll<HTMLElement>("[data-gwen-layer]")];
    expect(layers.map(({ style }) => style.pointerEvents)).toEqual(["none", "none", "none"]);
  });

  it("is made at the first box, and an extension is told", async () => {
    const session = await openSession();
    const { hooks } = session.handle.engine;
    const told: string[] = [];
    hooks.hook("renderer-html:layer-added", ({ name }) => void told.push(name));
    await session.handle.advance(2, STEP);
    const names = () => session.handle.engine.inject("renderer-html:extension").layerNames();
    expect(names()).toEqual(["world", "hud"]);
    await spawn(session, () => useBox({ ...SIZE, color: "#100" }));
    await spawn(session, () => useBox({ ...SIZE, color: "#200" }));
    expect(told).toEqual(["gwen:visual"]);
    expect(names()).toEqual(["world", "hud", "gwen:visual"]);
  });
});
