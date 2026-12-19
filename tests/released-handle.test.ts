/** A `useHTML` handle whose scope ended draws nothing (#36). Real engine, real WASM, real plugin. */

import { afterEach, describe, expect, it } from "vitest";
import { defineActor, defineActorPool, definePrefab, useActor, useActorPool } from "#gwen/actor";
import { withCleanup } from "#gwen/core";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { closeSessions, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

/** The slots of the `hud` layer. */
const hudSlots = (session: Session): NodeListOf<Element> =>
  session.container.querySelectorAll('[data-gwen-layer="renderer:html:hud"] [data-gwen-slot]');

/** Scene `A` (it keeps its `useHTML("hud", "kept")` handle) entered by `startScenes`, then replaced by `B`. */
async function keptFromEndedScene(): Promise<{ session: Session; kept: HTMLRendererHandle }> {
  const session = await openSession({}, true, undefined, { scenes: true });
  await session.handle.advance(1, 1 / 60);
  const box: { kept?: HTMLRendererHandle } = {};
  const A = defineScene("A", () => {
    const html = useHTML("hud", "kept");
    box.kept = html;
    onEnter(() => html.mount("<p>a</p>"));
  });
  const B = defineScene("B", () => {});
  await startScenes(
    session.handle.engine,
    (registry) => {
      registry.register(A);
      registry.register(B);
    },
    "A",
  );
  expect(hudSlots(session).length).toBe(1);
  await session.handle.engine.run(() => useScenes()).replace("B");
  expect(hudSlots(session).length).toBe(0);
  const kept = box.kept;
  if (kept === undefined) throw new Error("scene A did not run");
  return { session, kept };
}

describe("a handle kept after its scene ended (startScenes, useScenes().replace)", () => {
  const calls: Array<[string, (html: HTMLRendererHandle) => void]> = [
    ["mount", (html) => html.mount("<p>zombie</p>")],
    ["update", (html) => html.update({ hp: 1 })],
    ["syncWorldPosition", (html) => html.syncWorldPosition(1, 2)],
  ];

  it.each(calls)("%s() leaves 0 node in the layer", async (_name, call) => {
    const { session, kept } = await keptFromEndedScene();
    call(kept);
    await session.handle.advance(1, 1 / 60);
    expect(hudSlots(session).length).toBe(0);
  });

  it("setVisible() does not hide the slot a live handle of the same key owns", async () => {
    const { session, kept } = await keptFromEndedScene();
    const [live] = session.handle.engine.run(() => withCleanup(() => useHTML("hud", "kept")));
    live.mount("<p>live</p>");
    kept.setVisible(false);
    const slots = hudSlots(session);
    expect(slots.length).toBe(1);
    expect(slots[0] instanceof HTMLElement ? slots[0].style.display : "absent").toBe("");
  });

  it("follow() leaves 0 node after the next render", async () => {
    const { session, kept } = await keptFromEndedScene();
    const id = spawnAt(session, 4, 5);
    kept.follow(id);
    await session.handle.advance(2, 1 / 60);
    expect(hudSlots(session).length).toBe(0);
  });
});

describe("no scene at all: a handle kept after its actor is despawned", () => {
  it("update() on the next frame leaves 0 node; a pooled actor acquired again still draws", async () => {
    const session = await openSession();
    await session.handle.advance(1, 1 / 60);
    const handles: HTMLRendererHandle[] = [];
    const Enemy = defineActor(definePrefab([]), () => {
      const bar = useHTML("hud", "enemy-hp");
      bar.mount("<progress></progress>");
      handles.push(bar);
      return {};
    });
    const Pool = defineActorPool(Enemy, { size: 1 });
    await session.handle.engine.use(Enemy.plugin);
    await session.handle.engine.use(Pool.plugin);
    const [[enemies, pool]] = session.handle.engine.run(() =>
      withCleanup(() => [useActor(Enemy), useActorPool(Pool)] as const),
    );
    const id = session.handle.engine.run(() => enemies.spawn());
    expect(hudSlots(session).length).toBe(1);
    session.handle.engine.run(() => enemies.despawn(id));
    await session.handle.advance(1, 1 / 60);
    const kept = handles.at(-1);
    kept?.update({ hp: 0 });
    kept?.mount("<progress></progress>");
    await session.handle.advance(1, 1 / 60);
    expect(hudSlots(session).length).toBe(0);

    // A pool release pauses the scope of the actor and does not end it: its handle still draws.
    const pooled = session.handle.engine.run(() => pool.acquire());
    pool.release(pooled);
    await session.handle.advance(1, 1 / 60);
    session.handle.engine.run(() => pool.acquire());
    await session.handle.advance(1, 1 / 60);
    handles.at(-1)?.mount("<p>again</p>");
    expect(hudSlots(session).length).toBe(1);
  });
});

describe("a handle unmounted by hand while its scope lives", () => {
  it("mount() after unmount() draws again, twice", async () => {
    const session = await openSession();
    await session.handle.advance(1, 1 / 60);
    const [html] = session.handle.engine.run(() => withCleanup(() => useHTML("hud", "re")));
    const seen: number[] = [];
    for (let cycle = 0; cycle < 2; cycle += 1) {
      html.mount(`<p>${cycle}</p>`);
      html.unmount();
      seen.push(hudSlots(session).length);
      html.mount(`<p>${cycle}</p>`);
      seen.push(hudSlots(session).length);
    }
    expect(seen).toEqual([0, 1, 0, 1]);
  });
});

describe("two scopes, one layer and key", () => {
  it("ending the first scope kills its handle and not the second one", async () => {
    const session = await openSession();
    await session.handle.advance(1, 1 / 60);
    const handles: HTMLRendererHandle[] = [];
    const Tag = defineActor(definePrefab([]), () => {
      handles.push(useHTML("hud", "shared"));
      return {};
    });
    await session.handle.engine.use(Tag.plugin);
    const [tags] = session.handle.engine.run(() => withCleanup(() => useActor(Tag)));
    const firstId = session.handle.engine.run(() => tags.spawn());
    session.handle.engine.run(() => tags.spawn());
    const [first, second] = handles;
    if (first === undefined || second === undefined) throw new Error("two actors expected");
    session.handle.engine.run(() => tags.despawn(firstId));
    second.mount("<p>second</p>");
    first.mount("<p>first</p>");
    first.setVisible(false);
    first.unmount();
    const slots = hudSlots(session);
    const slot = slots[0];
    expect({
      count: slots.length,
      html: slot?.innerHTML,
      display: slot instanceof HTMLElement ? slot.style.display : "absent",
    }).toEqual({ count: 1, html: "<p>second</p>", display: "" });

    await session.handle.engine.stop();
    second.mount("<p>after stop</p>");
    expect(hudSlots(session).length).toBe(0);
  });
});
