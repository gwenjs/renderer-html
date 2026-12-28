// `./hud`: `useHudText`, the text of `#gwen/hud` (#62). What Chromium paints is in tests/e2e/hud.pw.ts.
// Real engine and real WASM, real render host, real plugin, real pools and scenes (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, Types, withCleanup } from "#gwen/core";
import { defineActor, defineActorPool, definePrefab, useActor, useActorPool } from "#gwen/actor";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { startScenes } from "@gwenjs/core/testing";
import type { EntityId } from "@gwenjs/schema";
import { useHudText } from "../src/hud.js";
import { closeSessions, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const STEP = 1 / 60;
type Corner = Parameters<typeof useHudText>[1];

/** The texts that show in each corner, from the top down. */
function shown({ container }: Session): Record<"left" | "right", string[]> {
  const texts = (side: "left" | "right") =>
    [...container.querySelectorAll<HTMLElement>("[data-gwen-hud]")]
      .filter((el) => el.style.display !== "none" && el.parentElement?.style[side] !== "")
      .map((el) => `${el.dataset.gwenHud}=${el.textContent}`);
  return { left: texts("left"), right: texts("right") };
}

/** Spawns one actor that shows `text` under `name`. */
async function spawn(session: Session, name: string, corner: Corner, text: string) {
  const made: { hud: ReturnType<typeof useHudText> }[] = [];
  const Actor = defineActor(() => {
    const hud = useHudText(name, corner);
    hud.set(text);
    made.push({ hud });
  });
  const { engine } = session.handle;
  await engine.use(Actor.plugin);
  const id = engine.run(() => withCleanup(() => useActor(Actor).spawn({ at: [0, 0] })))[0];
  const [first] = made;
  if (first === undefined) throw new Error("the actor did not run");
  return { ...first, despawn: () => engine.run(() => withCleanup(() => useActor(Actor).despawn(id))) };
}

describe("useHudText", () => {
  it("puts each text in its corner, the first made on top, and set changes one of them", async () => {
    const session = await openSession();
    const { hud } = await spawn(session, "score", "top-left", "0");
    await spawn(session, "lives", "top-left", "3");
    await spawn(session, "time", "top-right", "99");
    await session.handle.advance(1, STEP);
    hud.set("12");
    expect(shown(session)).toEqual({ left: ["score=12", "lives=3"], right: ["time=99"] });
  });

  it("two actors that ask for the same name have each their text", async () => {
    const session = await openSession();
    await spawn(session, "score", "top-left", "1");
    const second = await spawn(session, "score", "top-left", "2");
    second.hud.set("3");
    await session.handle.advance(1, STEP);
    expect(shown(session).left).toEqual(["score=1", "score=3"]);
  });

  it("goes away with its actor, and a set made later shows nothing", async () => {
    const session = await openSession();
    const { hud, despawn } = await spawn(session, "score", "top-left", "1");
    await spawn(session, "lives", "top-left", "3");
    despawn();
    hud.set("2");
    await session.handle.advance(1, STEP);
    expect(session.container.querySelectorAll("[data-gwen-hud]").length).toBe(1);
    expect(shown(session).left).toEqual(["lives=3"]);
  });

  it("shows markup as text", async () => {
    const session = await openSession();
    await spawn(session, "score", "top-left", "<b>1</b>");
    await session.handle.advance(1, STEP);
    expect(shown(session).left).toEqual(["score=<b>1</b>"]);
    expect(session.container.querySelector("[data-gwen-hud] b")).toBeNull();
  });

  it("two engines on one page have each their texts", async () => {
    const [one, two] = [await openSession(), await openSession()];
    await spawn(one, "score", "top-left", "1");
    await spawn(two, "score", "top-left", "2");
    for (const { handle } of [one, two]) await handle.advance(1, STEP);
    expect([shown(one).left, shown(two).left]).toEqual([["score=1"], ["score=2"]]);
  });

  it("stays shown when a viewport goes away, the first one or the last one", async () => {
    const session = await openSession();
    const { hud } = await spawn(session, "score", "top-left", "1");
    const viewports = session.handle.engine.inject("viewportManager");
    viewports.set("map", { x: 0.5, y: 0, width: 0.5, height: 1 });
    await session.handle.advance(1, STEP);
    const layer = session.container.querySelector<HTMLElement>('[data-gwen-layer$="gwen:hud"]');
    for (const [viewport, text] of [["main", "2"], ["map", "3"]] as const) {
      viewports.remove(viewport);
      hud.set(text);
      await session.handle.advance(1, STEP);
      expect(layer?.style.display).toBe("");
      expect(shown(session).left).toEqual([`score=${text}`]);
    }
  });

  it("called with no owner, it throws under its own name and puts nothing in the page", async () => {
    const session = await openSession();
    const call = () => session.handle.engine.run(() => useHudText("score", "top-left"));
    expect(call).toThrow(
      expect.objectContaining({ code: "CORE:OUTSIDE_CLEANUP_CONTEXT", composable: "useHudText" }),
    );
    expect(session.container.querySelector("[data-gwen-layer$='gwen:hud']")).toBeNull();
  });

  it("each text counts for one node in the stats of the renderer, until it goes away", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    const nodes = async () => {
      await session.handle.advance(1, STEP);
      return engine.inject("layerManager").getStats().renderers["renderer:html"]?.layers["gwen:hud"]?.domNodes;
    };
    const { despawn } = await spawn(session, "score", "top-left", "1");
    await spawn(session, "score", "top-right", "2");
    expect(await nodes()).toBe(2);
    despawn();
    expect(await nodes()).toBe(1);
  });

  it("the layer is above the ones of the boxes and takes no click, and an extension is told", async () => {
    const session = await openSession();
    const told: string[] = [];
    session.handle.engine.hooks.hook("renderer-html:layer-added", ({ name }) => void told.push(name));
    await spawn(session, "score", "top-left", "1");
    await spawn(session, "lives", "top-right", "3");
    await session.handle.advance(1, STEP);
    const style = session.container.querySelector<HTMLElement>('[data-gwen-layer$="gwen:hud"]')?.style;
    expect([style?.zIndex, style?.pointerEvents, style?.position]).toEqual(["100", "none", "absolute"]);
    expect(told).toEqual(["gwen:hud"]);
  });
});

/** The layers of the page from the back to the front: by `z-index`, then by place in the page. */
function painted({ container }: Session): string[] {
  return [...container.querySelectorAll<HTMLElement>("[data-gwen-layer]")]
    .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))
    .map((el) => el.dataset.gwenLayer?.replace("renderer:html:", "") ?? "");
}

describe("the layer of the texts", () => {
  it("is behind a layer of a higher order, and in front of one declared at the same order", async () => {
    const session = await openSession({ layers: { over: { order: 101 }, same: { order: 100 } } });
    await spawn(session, "score", "top-left", "1");
    await session.handle.advance(1, STEP);
    expect(painted(session)).toEqual(["same", "gwen:hud", "over"]);
  });

  it("is made once when an extension shows a text as soon as it is told", async () => {
    const session = await openSession();
    const told: string[] = [];
    session.handle.engine.hooks.hook("renderer-html:layer-added", ({ name }) => {
      told.push(name);
      // The cap ends the test when each text makes a layer.
      if (told.length < 4) withCleanup(() => useHudText("fps", "top-right").set("60"));
    });
    await spawn(session, "score", "top-left", "1");
    await session.handle.advance(1, STEP);
    expect(told).toEqual(["gwen:hud"]);
    expect(shown(session)).toEqual({ left: ["score=1"], right: ["fps=60"] });
    const stats = session.handle.engine.inject("layerManager").getStats();
    expect(stats.renderers["renderer:html"]?.layers["gwen:hud"]?.domNodes).toBe(2);
  });
});

describe("a text made while the game runs", () => {
  it("is in a layer that covers the screen, like one made before the first frame", async () => {
    const places = [];
    for (const first of ["the text", "the frame"]) {
      const session = await openSession();
      if (first === "the frame") await session.handle.advance(1, STEP);
      await spawn(session, "score", "top-left", "1");
      await session.handle.advance(1, STEP);
      const layer = session.container.querySelector<HTMLElement>('[data-gwen-layer$="gwen:hud"]');
      places.push([layer?.style.position, Number.parseFloat(layer?.style.inset ?? ""), shown(session).left]);
    }
    expect(places).toEqual([["absolute", 0, ["score=1"]], ["absolute", 0, ["score=1"]]]);
  });
});

/** A level whose scene, system and pooled actor have each a text, and a scene to push above it. */
async function level(above: { overlay: "modal" } | Record<never, never>) {
  const session = await openSession({}, true, undefined, { scenes: true });
  await session.handle.advance(1, STEP);
  const Tag = defineComponent({ name: "HudTag", schema: { on: Types.bool } });
  const Shot = defineActor(definePrefab([Tag]), () => useHudText("actor", "top-left").set("1"));
  const Shots = defineActorPool(Shot, { size: 1 });
  const Timer = defineSystem(() => useHudText("system", "top-left").set("2"));
  const held: { pool?: { acquire(): EntityId; release(id: EntityId): void }; shot?: EntityId } = {};
  const Level = defineScene("Level", () => {
    const pool = useActorPool(Shots);
    held.pool = pool;
    useSystem(Timer());
    useHudText("scene", "top-left").set("3");
    onEnter(() => void (held.shot ??= pool.acquire()));
  }, { keepAlive: true });
  const Above = defineScene("Above", () => {}, above);
  const End = defineScene("End", () => {});
  await startScenes(session.handle.engine, (registry) => {
    for (const scene of [Level, Above, End]) registry.register(scene);
  }, "Level");
  const { pool, shot } = held;
  if (pool === undefined || shot === undefined) throw new Error("Level did not run");
  const nav = session.handle.engine.run(() => useScenes());
  const names = async () => {
    await session.handle.advance(2, STEP);
    return shown(session).left.map((text) => text.split("=")[0]).sort();
  };
  return { nav, pool, shot, names };
}
const ALL = ["actor", "scene", "system"];

describe("a text whose owner does not run", () => {
  it("is hidden while its scene sleeps, and shown when the scene wakes", async () => {
    const { nav, names } = await level({});
    expect(await names()).toEqual(ALL);
    await nav.push("Above");
    expect(await names()).toEqual([]);
    await nav.back();
    expect(await names()).toEqual(ALL);
  });

  it("stays shown under a modal scene, but not when its actor is in the pool", async () => {
    const { nav, pool, shot, names } = await level({ overlay: "modal" });
    await nav.push("Above");
    expect(await names()).toEqual(ALL);
    pool.release(shot);
    expect(await names()).toEqual(["scene", "system"]);
    await nav.back();
    expect(await names()).toEqual(["scene", "system"]);
    pool.acquire();
    expect(await names()).toEqual(ALL);
  });

  it("goes away with the scene that made it", async () => {
    const { nav, names } = await level({});
    expect(await names()).toEqual(ALL);
    await nav.replace("End");
    expect(await names()).toEqual([]);
  });
});
