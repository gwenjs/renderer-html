// A followed element while the simulation is held (#56): a new actor is hidden, then at its own place from the next picture.
// Real engine, real scenes, real render host, real plugin (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { useActor } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import { useHTML } from "../src/composables/use-html.js";
import { RENDERER_HTML_PLUGIN_NAME } from "../src/extension.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { closeSessions, LAYERS, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";
import { defineShot, DT, expectPlaced, followNew, HIDDEN, inUpdate, look, openGame, ORIGIN, pictures, POSE } from "./support/pictures.js";

afterEach(closeSessions);

/** A picture of 144 Hz: most of them run no fixed step at `physicsHz` 60. */
const SHORT = 1 / 144;

/** Every look is hidden or the pose, and the element ends drawn at its pose. */
function expectNeverAway(seen: readonly string[], pose = POSE): void {
  expect(seen.filter((one) => one !== HIDDEN && one !== pose)).toEqual([]);
  expect(seen.at(-1)).toBe(pose);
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
