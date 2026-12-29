// A followed element while the simulation is held (#56): a new actor is hidden, then at its own place from the next picture.
// Real engine, real scenes, real render host, real plugin (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import {
  defineActor,
  defineActorPool,
  onStart,
  useActor,
  useActorPool,
  useEntityId,
  useTransform,
} from "#gwen/actor";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { startScenes } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import { entityIndex } from "@gwenjs/schema";
import type { EntityId } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import { RENDERER_HTML_PLUGIN_NAME } from "../src/extension.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { closeSessions, LAYERS, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const DT = 1 / 60;
/** A picture of 144 Hz: most of them run no fixed step at `physicsHz` 60. */
const SHORT = 1 / 144;
const POSE = "translate(300px, 200px)";
/** Drawn, not placed: the origin of the layer. */
const ORIGIN = "untouched";
const HIDDEN = "hidden";

/** What a paint would show of slot `key` now, with no render in between. */
function look(session: Session, key = "enemy"): string {
  const slot = session.container.querySelector(`[data-gwen-slot="${key}"]`);
  if (!(slot instanceof HTMLElement)) return "absent";
  if (slot.style.display === "none" || slot.style.visibility === "hidden") return HIDDEN;
  return slot.style.transform === "" ? ORIGIN : slot.style.transform;
}

/** The looks of `count` pictures of `dt` seconds. */
async function pictures(session: Session, count: number, dt = DT, key = "enemy"): Promise<string[]> {
  const seen: string[] = [];
  for (let at = 0; at < count; at += 1) {
    await session.handle.advance(1, dt);
    seen.push(look(session, key));
  }
  return seen;
}

/** Every look is hidden or the pose, and the element ends drawn at its pose. */
function expectNeverAway(seen: readonly string[], pose = POSE): void {
  expect(seen.filter((one) => one !== HIDDEN && one !== pose)).toEqual([]);
  expect(seen.at(-1)).toBe(pose);
}

/** Every look is the pose: never hidden, never at another place. */
function expectPlaced(seen: readonly string[], pose = POSE): void {
  expect(seen).toEqual(seen.map(() => pose));
}

/** An actor that mounts the element in `layer` and follows itself. */
function defineShot(layer: string, key = "enemy") {
  return defineActor(() => {
    const id = useEntityId();
    useTransform();
    const html = useHTML(layer, key);
    onStart(() => {
      html.mount("<b>e</b>");
      html.follow(id);
    });
  });
}

/** A mounted element of a running game. It follows nothing yet. */
async function openGame(physicsHz = 60, layer = "hud") {
  const session = await openSession({}, true, physicsHz);
  await session.handle.advance(2, DT);
  const [html] = session.handle.engine.run(() => withCleanup(() => useHTML(layer, "enemy")));
  html.mount("<b>e</b>");
  return { session, html, time: session.handle.engine.time };
}

/** A handle on the slot of the element. */
function handleOf(session: Session): HTMLRendererHandle {
  const [html] = session.handle.engine.run(() => withCleanup(() => useHTML("hud", "enemy")));
  return html;
}

/** Install the renderer in a session opened without it: after the listeners or the hold of the test. */
async function installRenderer(session: Session): Promise<void> {
  const { engine } = session.handle;
  await engine.use(RenderHostPlugin({ container: session.container }));
  await engine.use(ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 800, height: 600 }) }));
  await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
  await session.handle.advance(1, DT);
}

/** Follow an actor spawned now at `x`, `y`: it has no pose yet. */
function followNew(session: Session, html: HTMLRendererHandle, x = 300, y = 200): EntityId {
  const id = spawnAt(session, x, y);
  html.follow(id);
  return id;
}

/** The look after one picture in which `run` happens in `engine:update`, as the code of a system does. */
async function inUpdate(session: Session, run: () => void): Promise<string> {
  let done = false;
  session.handle.engine.hooks.hook("engine:update", () => {
    if (!done) run();
    done = true;
  });
  await session.handle.advance(1, DT);
  return look(session);
}

describe.each([60, 0])("physicsHz %i", (physicsHz) => {
  it.each(["hud", "world"])(
    "modal, followed by an actor spawned in its onEnter, %s layer: at its place from the first picture, and after the close",
    async (layer) => {
      const session = await openSession({}, true, physicsHz, { scenes: true });
      const { engine } = session.handle;
      const Shot = defineShot(layer);
      let shoot = (): void => {};
      // The handle of the scene below: its actor outlives the modal.
      const Level = defineScene("Level", () => {
        const shots = useActor(Shot);
        shoot = () => void shots.spawn({ at: [300, 200] });
      });
      const Pause = defineScene("Pause", () => onEnter(() => shoot()), { overlay: "modal" });
      await startScenes(
        engine,
        (registry) => {
          registry.register(Level);
          registry.register(Pause);
        },
        "Level",
      );
      await session.handle.advance(3, DT);
      expect((await engine.run(() => useScenes()).push("Pause")).ok).toBe(true);
      expectPlaced(await pictures(session, 3));
      expect((await engine.run(() => useScenes()).back()).ok).toBe(true);
      // The page can be painted here, before the next render.
      expectPlaced([look(session), ...(await pictures(session, 6, SHORT))]);
    },
  );

  it("a scene change whose async onEnter spawns then awaits: at its place from the next picture, during the await, at its end and after", async () => {
    const session = await openSession({}, true, physicsHz, { scenes: true });
    const { engine } = session.handle;
    const Coin = defineShot("hud");
    let load = (): void => {};
    const loaded = new Promise<void>((done) => {
      load = done;
    });
    let spawned = (): void => {};
    const entered = new Promise<void>((done) => {
      spawned = done;
    });
    const Level = defineScene("Level", () => {});
    const Next = defineScene("Next", () => {
      const coins = useActor(Coin);
      onEnter(async () => {
        coins.spawn({ at: [300, 200] });
        spawned();
        await loaded;
      });
    });
    await startScenes(
      engine,
      (registry) => {
        registry.register(Level);
        registry.register(Next);
      },
      "Level",
    );
    await session.handle.advance(3, DT);
    // The look of the first moment after the last hold ends: no render ran in between.
    let atRelease = "";
    engine.hooks.hook("engine:resume", () => {
      atRelease ||= look(session);
    });
    const change = engine.run(() => useScenes()).replace("Next");
    await entered;
    expect(engine.time.simulationHoldReasons).toEqual(["navigation"]);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 3));
    load();
    expect((await change).ok).toBe(true);
    expect(atRelease).toBe(POSE);
    expectPlaced([look(session), ...(await pictures(session, 6, SHORT))]);
  });

  it("follow in a hold: hidden at once, at the pose from the next picture, still there at the release", async () => {
    const { session, html, time } = await openGame(physicsHz);
    const release = time.holdSimulation();
    followNew(session, html);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 3));
    release();
    expectPlaced([look(session), ...(await pictures(session, 6, SHORT))]);
  });

  it("a hold taken while the element waits: still hidden, at the pose from the next picture, still there at the release", async () => {
    const { session, html, time } = await openGame(physicsHz);
    followNew(session, html);
    expect(look(session)).toBe(HIDDEN);
    const release = time.holdSimulation();
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2));
    release();
    expectPlaced([look(session), ...(await pictures(session, 6, SHORT))]);
  });

  it("a hold released in an update: at the pose before it, in its picture and after", async () => {
    const { session, html, time } = await openGame(physicsHz);
    const release = time.holdSimulation();
    followNew(session, html);
    expectPlaced(await pictures(session, 1));
    // The pass that releases began held: it commits nothing, its picture keeps the pose of the hold.
    expect(await inUpdate(session, release)).toBe(POSE);
    expectPlaced(await pictures(session, 3));
  });

  it("a hold taken in an update after the follow: hidden in that picture, at the pose from the next one, before and after the release", async () => {
    const { session, html, time } = await openGame(physicsHz);
    let release = (): void => {};
    let taken = "";
    const first = await inUpdate(session, () => {
      followNew(session, html);
      release = time.holdSimulation();
      taken = look(session);
    });
    expect(taken).toBe(HIDDEN);
    // Spawned in the update of this picture, after its poses: the place comes with the next one.
    expect(first).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2));
    release();
    expectPlaced([look(session), ...(await pictures(session, 3))]);
  });

  it("a hold taken and released in an update: no picture at the origin", async () => {
    const { session, html, time } = await openGame(physicsHz);
    let released = "";
    const first = await inUpdate(session, () => {
      const release = time.holdSimulation();
      followNew(session, html);
      release();
      released = look(session);
    });
    expect(released).toBe(HIDDEN);
    expectNeverAway([first, ...(await pictures(session, 3))]);
  });
});

describe("in a hold", () => {
  it("two holds: hidden until the next picture, then the end of one or both changes nothing", async () => {
    const { session, html, time } = await openGame();
    const first = time.holdSimulation();
    const second = time.holdSimulation("dialog");
    followNew(session, html);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 1));
    first();
    expect(look(session)).toBe(POSE);
    second();
    expect(look(session)).toBe(POSE);
  });

  it("setVisible(false) stays hidden in the hold, at the release and at the pose", async () => {
    const { session, html, time } = await openGame();
    html.setVisible(false);
    followNew(session, html);
    const release = time.holdSimulation();
    expect([look(session), ...(await pictures(session, 2))]).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    release();
    expect([look(session), ...(await pictures(session, 2))]).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    html.setVisible(true);
    expect(look(session)).toBe(POSE);
  });

  it("setVisible(true) in the hold does not show the element before its pose", async () => {
    const { session, html, time } = await openGame();
    html.setVisible(false);
    const release = time.holdSimulation();
    followNew(session, html);
    html.setVisible(true);
    expect(look(session)).toBe(HIDDEN);
    release();
    expectNeverAway([look(session), ...(await pictures(session, 3))]);
  });

  it("a reused handle is never at its last place in the hold: hidden, then at its new actor", async () => {
    const { session, html, time } = await openGame();
    followNew(session, html);
    expect((await pictures(session, 3)).at(-1)).toBe(POSE);
    const release = time.holdSimulation();
    followNew(session, html, 70, 80);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2), "translate(70px, 80px)");
    release();
    expectPlaced([look(session), ...(await pictures(session, 3))], "translate(70px, 80px)");
  });

  it("an actor that already has a pose: hidden until the next picture, which draws it there", async () => {
    const { session, html, time } = await openGame();
    const id = spawnAt(session, 300, 200);
    await session.handle.advance(3, DT);
    time.holdSimulation();
    html.follow(id);
    expect(look(session)).toBe(HIDDEN);
    expect(await pictures(session, 2)).toEqual([POSE, POSE]);
  });

  it("a hold taken between the follow of an actor that has a pose and the next picture: not at the origin", async () => {
    const { session, html, time } = await openGame();
    const id = spawnAt(session, 300, 200);
    await session.handle.advance(3, DT);
    html.follow(id);
    time.holdSimulation();
    expect(look(session)).toBe(HIDDEN);
    expect(await pictures(session, 1)).toEqual([POSE]);
  });

  it("a place written by the game in the hold stays shown at the release", async () => {
    const { session, html, time } = await openGame();
    const release = time.holdSimulation();
    followNew(session, html);
    html.syncWorldPosition(10, 20);
    release();
    expect(look(session)).toBe("translate(10px, 20px)");
  });

  it("follow(null) in the hold ends the wait: the release does not hide the element", async () => {
    const { session, html, time } = await openGame();
    const release = time.holdSimulation();
    followNew(session, html);
    html.follow(null);
    release();
    expect([look(session), ...(await pictures(session, 2))]).toEqual([ORIGIN, ORIGIN, ORIGIN]);
  });

  it.each(["no transform node", "destroyed"])("an entity that is never placed (%s) stays shown", async (kind) => {
    const { session, html, time } = await openGame();
    const { engine } = session.handle;
    const release = time.holdSimulation();
    const id = kind === "destroyed" ? spawnAt(session, 300, 200) : engine.createEntity();
    html.follow(id);
    if (kind === "destroyed") engine.destroyEntity(id);
    expect(await pictures(session, 2)).toEqual([ORIGIN, ORIGIN]);
    release();
    expect([look(session), ...(await pictures(session, 2))]).toEqual([ORIGIN, ORIGIN, ORIGIN]);
  });

  it("a world slot is still hidden before its first camera transform", async () => {
    const { session, html, time } = await openGame(60, "world");
    followNew(session, html);
    const release = time.holdSimulation();
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 1));
    release();
    expect(look(session)).toBe(POSE);
  });

  it("two engines: a picture of the one held does not show the element of the other", async () => {
    const a = await openGame();
    const b = await openGame();
    followNew(a.session, a.html);
    followNew(b.session, b.html);
    a.time.holdSimulation();
    expect([look(a.session), look(b.session)]).toEqual([HIDDEN, HIDDEN]);
    expectPlaced(await pictures(a.session, 1));
    expect(look(b.session)).toBe(HIDDEN);
  });

  it("a renderer installed in a hold: hidden, then at the pose from the next picture", async () => {
    const session = await openSession({}, false);
    const { engine } = session.handle;
    const release = engine.time.holdSimulation();
    await installRenderer(session);
    followNew(session, handleOf(session));
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 1));
    release();
    expect(look(session)).toBe(POSE);
  });

  it("a listener that ran before the renderer takes a new hold at the resume: hidden, then at the pose in the new hold and after", async () => {
    const session = await openSession({}, false);
    const { engine } = session.handle;
    let last = (): void => {};
    let taken = false;
    // Registered first, so the renderer hears the pause of the new hold, then the end of the old one.
    engine.hooks.hook("engine:resume", () => {
      if (taken) return;
      taken = true;
      last = engine.time.holdSimulation("dialog");
    });
    await installRenderer(session);
    const html = handleOf(session);
    const release = engine.time.holdSimulation();
    followNew(session, html);
    release();
    expect(engine.time.simulationPaused).toBe(true);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2));
    last();
    expect(look(session)).toBe(POSE);
  });

  it("two handles on one slot: the one that waits keeps it hidden until its pose, as outside a hold", async () => {
    const { session, html, time } = await openGame();
    const other = handleOf(session);
    const release = time.holdSimulation();
    followNew(session, html);
    other.syncWorldPosition(10, 20);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2));
    release();
    expectPlaced([look(session), ...(await pictures(session, 3))]);
  });

  it("follow(other) in the hold: hidden, then at the pose of the other, in the hold and after", async () => {
    const { session, html, time } = await openGame();
    const release = time.holdSimulation();
    followNew(session, html);
    followNew(session, html, 70, 80);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2), "translate(70px, 80px)");
    release();
    expectPlaced([look(session), ...(await pictures(session, 3))], "translate(70px, 80px)");
  });

  it("unmount then mount in the hold: the new slot is shown, a new follow hides it until its pose", async () => {
    const { session, html, time } = await openGame();
    const release = time.holdSimulation();
    followNew(session, html);
    html.unmount();
    expect(look(session)).toBe("absent");
    html.mount("<b>e</b>");
    expect(await pictures(session, 1)).toEqual([ORIGIN]);
    followNew(session, html, 70, 80);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2), "translate(70px, 80px)");
    release();
    expect(look(session)).toBe("translate(70px, 80px)");
  });

  it("unmount then mount in the hold, with no new follow: shown for good, never placed by the old actor", async () => {
    const { session, html, time } = await openGame();
    const release = time.holdSimulation();
    followNew(session, html);
    html.unmount();
    html.mount("<b>e</b>");
    release();
    expect([look(session), ...(await pictures(session, 3))]).toEqual([ORIGIN, ORIGIN, ORIGIN, ORIGIN]);
  });

  it("the renderer removed then installed again: the old one shows nothing, the new one places its element", async () => {
    const { session, html, time } = await openGame();
    const { engine } = session.handle;
    const errors: unknown[] = [];
    engine.hooks.hook("engine:error", (event) => void errors.push(event));
    followNew(session, html);
    const old = session.container.querySelector('[data-gwen-slot="enemy"]');
    if (!(old instanceof HTMLElement)) throw new Error("no slot");
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    time.holdSimulation()();
    const release = time.holdSimulation();
    expect(old.style.visibility).toBe(HIDDEN);
    await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    await session.handle.advance(1, DT);
    followNew(session, handleOf(session));
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 1));
    release();
    expectPlaced([look(session), ...(await pictures(session, 3))]);
    expect(errors).toEqual([]);
  });
});

/** The place of the second life of a pooled actor. */
const SECOND = "translate(70px, 80px)";

/** A running game with a pool of one actor that mounts an element of its own, `shot`, and follows itself. */
async function openPool(physicsHz: number) {
  const game = await openGame(physicsHz);
  const { engine } = game.session.handle;
  const Shot = defineShot("hud", "shot");
  const Shots = defineActorPool(Shot, { size: 1 });
  await engine.use(Shot.plugin);
  await engine.use(Shots.plugin);
  return { ...game, pool: engine.run(() => useActorPool(Shots)) };
}

describe.each([60, 0])("made in a hold, physicsHz %i", (physicsHz) => {
  it.each(["hud", "world"])(
    "spawned in the own update of a modal, %s layer: hidden for one picture, then at its place while the menu is open",
    async (layer) => {
      const session = await openSession({}, true, physicsHz, { scenes: true });
      const { engine } = session.handle;
      const Shot = defineShot(layer);
      let spawned = false;
      const Menu = defineSystem("menu", () => {
        const shots = useActor(Shot);
        onUpdate(() => {
          if (!spawned) shots.spawn({ at: [300, 200] });
          spawned = true;
        });
      });
      const Level = defineScene("Level", () => {});
      const Pause = defineScene("Pause", () => void useSystem(Menu()), { overlay: "modal" });
      await startScenes(
        engine,
        (registry) => {
          registry.register(Level);
          registry.register(Pause);
        },
        "Level",
      );
      await session.handle.advance(3, DT);
      expect((await engine.run(() => useScenes()).push("Pause")).ok).toBe(true);
      expect(await pictures(session, 4)).toEqual([HIDDEN, POSE, POSE, POSE]);
      expect(engine.time.simulationHoldReasons).toEqual(["overlay"]);
    },
  );

  it("under a parent: hidden for one picture, then at its world place", async () => {
    const { session, html, time } = await openGame(physicsHz);
    const parent = spawnAt(session, 100, 50);
    await session.handle.advance(3, DT);
    time.holdSimulation();
    const first = await inUpdate(session, () => {
      const id = spawnAt(session, 20, 5);
      const wasm = session.handle.bridge.engine();
      wasm.set_entity_parent(entityIndex(id), entityIndex(parent), false);
      html.follow(id);
    });
    expect(first).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2), "translate(120px, 55px)");
  });

  it("an actor whose own place is the origin is seen: hidden for one picture, then placed at 0, 0", async () => {
    const { session, html, time } = await openGame(physicsHz);
    time.holdSimulation();
    expect(await inUpdate(session, () => followNew(session, html, 0, 0))).toBe(HIDDEN);
    expectPlaced(await pictures(session, 2), "translate(0px, 0px)");
  });

  it("follow(null) then syncWorldPosition moves the element in the hold, and it stays there after", async () => {
    const { session, html, time } = await openGame(physicsHz);
    const release = time.holdSimulation();
    followNew(session, html);
    expect(look(session)).toBe(HIDDEN);
    expectPlaced(await pictures(session, 1));
    html.follow(null);
    html.syncWorldPosition(10, 20);
    expectPlaced([look(session), ...(await pictures(session, 2))], "translate(10px, 20px)");
    release();
    expectPlaced([look(session), ...(await pictures(session, 2))], "translate(10px, 20px)");
  });

  it("a pooled actor given back before the hold, then followed: hidden in the hold and after, as outside a hold", async () => {
    const { session, html, time, pool } = await openPool(physicsHz);
    const id = pool.acquire({ at: [300, 200] });
    await session.handle.advance(2, DT);
    pool.release(id);
    await session.handle.advance(2, DT);
    const release = time.holdSimulation();
    html.unmount();
    html.mount("<b>e</b>");
    html.follow(id);
    expect(await pictures(session, 3)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    release();
    expect(await pictures(session, 3)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
  });

  it("a pooled actor taken again in the hold: hidden while it is given back, at its new place on the next picture", async () => {
    const { session, html, time, pool } = await openPool(physicsHz);
    const id = pool.acquire({ at: [300, 200] });
    await session.handle.advance(2, DT);
    pool.release(id);
    await session.handle.advance(2, DT);
    const release = time.holdSimulation();
    html.unmount();
    html.mount("<b>e</b>");
    html.follow(id);
    expect(await pictures(session, 2)).toEqual([HIDDEN, HIDDEN]);
    expect(pool.acquire({ at: [70, 80] })).toBe(id);
    expectPlaced(await pictures(session, 3), SECOND);
    release();
    expectPlaced([look(session), ...(await pictures(session, 3))], SECOND);
  });
});

it("physicsHz 60, a pooled actor made then given back in the hold before a picture: hidden in the hold and after", async () => {
  const { session, time, pool } = await openPool(60);
  const release = time.holdSimulation();
  pool.release(pool.acquire({ at: [300, 200] }));
  expect(await pictures(session, 3, DT, "shot")).toEqual([HIDDEN, HIDDEN, HIDDEN]);
  release();
  expect(await pictures(session, 3, DT, "shot")).toEqual([HIDDEN, HIDDEN, HIDDEN]);
});
