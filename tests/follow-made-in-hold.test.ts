// An actor made while the simulation is held (#56), or taken from a pool. Cut from follow-hold.test.ts.
// Real engine, real scenes, real render host, real plugin (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { defineActorPool, useActor, useActorPool } from "#gwen/actor";
import { defineScene, useScenes, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { startScenes } from "@gwenjs/core/testing";
import { entityIndex } from "@gwenjs/schema";
import { closeSessions, openSession, spawnAt } from "./support/host.js";
import { defineShot, DT, expectPlaced, followNew, HIDDEN, inUpdate, look, openGame, pictures, POSE } from "./support/pictures.js";

afterEach(closeSessions);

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
