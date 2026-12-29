/**
 * A slot belongs to the scene, the actor, the system, the plugin or the zone that asked for it, not to its key (#73).
 * Real engine and WASM, real scenes, real render host, real plugin (happy-dom).
 */
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { defineActor, defineActorPool, definePrefab, useActor, useActorPool, useEntityId, useStates } from "#gwen/actor";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { defineZone, useZones } from "#gwen/zone";
import { startScenes } from "@gwenjs/core/testing";
import { definePlugin } from "@gwenjs/kit/plugin";
import { entityIndex } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { closeSessions, moveEachUpdate, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const DT = 1 / 60;
const LAYER_NAMES = ["world", "hud"] as const;

/** Every slot of the page, from the back to the front: its content, then its place or `hidden`. */
const slots = ({ container }: Session): string[] =>
  [...container.querySelectorAll<HTMLElement>("[data-gwen-slot]")].map((slot) => {
    const shown = slot.style.visibility !== "hidden" && slot.style.display !== "none";
    return `${slot.textContent} ${shown ? slot.style.transform || "not placed" : "hidden"}`;
  });

/** What the factory of a scene does. */
type Setup = (session: Session) => void;

/** A running game that starts in the first scene. `modal` is an overlay, `keepAlive` names a scene that sleeps on `push`. */
async function game(
  scenes: Record<string, Setup>,
  { modal, keepAlive, ...options }: Partial<HTMLRendererPluginOptions> & { modal?: Setup; keepAlive?: string } = {},
) {
  const session = await openSession(options, true, 60, { scenes: true });
  const [start = ""] = Object.keys(scenes);
  await startScenes(
    session.handle.engine,
    (registry) => {
      for (const [name, setup] of Object.entries(scenes)) registry.register(defineScene(name, () => setup(session), { keepAlive: name === keepAlive }));
      if (modal) registry.register(defineScene("modal", () => modal(session), { overlay: "modal" }));
    },
    start,
  );
  const nav = session.handle.engine.run(() => useScenes());
  /** The slots three pictures after `change`. */
  const after = async (change?: Promise<unknown>): Promise<string[]> => {
    await change;
    await session.handle.advance(3, DT);
    return slots(session);
  };
  return { session, nav, after };
}

/** A scene that draws `name` under the key `hero`, with no actor. */
const drawing = (name: string, layer: "world" | "hud" = "hud"): Setup => () => {
  const hero = useHTML(layer, "hero");
  hero.mount(name);
  hero.syncWorldPosition(0, 0);
};
const AT_ORIGIN = "translate(0px, 0px)";

describe("two scenes with the same key, one after the other", () => {
  for (const layer of LAYER_NAMES)
    for (const where of ["the factory", "onEnter"] as const)
      it(`mount in ${where}, layer ${layer}: each one is at its actor and follows it, also on the way back`, async () => {
        const level = (name: string, x: number): Setup => (session) => {
          const id = spawnAt(session, x);
          const hero = useHTML(layer, "hero");
          const draw = (): void => {
            hero.mount(name);
            hero.follow(id);
          };
          if (where === "onEnter") onEnter(draw);
          else draw();
          moveEachUpdate(session, id, 1);
        };
        const { nav, after } = await game({ meadow: level("meadow", 100), cave: level("cave", 500) });
        /** Where the only slot of the page is, or NaN when it is not there, hidden or not `name`. */
        const place = (found: string[], name: string): number =>
          Number(new RegExp(`^${name} translate\\((\\d+)px, 0px\\)$`).exec(found.join())?.[1]);
        const meadow = place(await after(), "meadow");
        const cave = place(await after(nav.replace("cave")), "cave");
        const moved = place(await after(), "cave");
        const back = place(await after(nav.replace("meadow")), "meadow");
        expect([Math.round(meadow / 100), Math.round(cave / 100), moved - cave, Math.round(back / 100)]).toEqual([1, 5, 3, 1]);
      });

  it("the content of the scene that ends is cleaned once, in its own slot, and the one of the next scene is not", async () => {
    const cleaned: string[] = [];
    const { nav, after } = await game(
      {
        meadow: () => useHTML("hud", "hero").mount({ name: "meadow" }),
        cave: () => useHTML("hud", "hero").mount({ name: "cave" }),
        empty: () => {},
      },
      {
        renderFn: (content, container) => {
          container.textContent = String(Reflect.get(Object(content), "name"));
          return () => void cleaned.push(`${container.textContent}`);
        },
      },
    );
    expect(await after(nav.replace("cave"))).toEqual(["cave not placed"]);
    expect(cleaned).toEqual(["meadow"]);
    expect(await after(nav.replace("empty"))).toEqual([]);
    expect(cleaned).toEqual(["meadow", "cave"]);
  });

  const late: Record<string, (hero: HTMLRendererHandle, session: Session) => void> = {
    mount: (hero) => hero.mount("late"),
    update: (hero) => hero.update({ hp: 1 }),
    setVisible: (hero) => hero.setVisible(false),
    syncWorldPosition: (hero) => hero.syncWorldPosition(9, 9),
    follow: (hero, session) => hero.follow(spawnAt(session, 9)),
    unmount: (hero) => hero.unmount(),
  };
  it.each(Object.keys(late))("a late %s() of the scene before does not touch the slot of the next one", async (call) => {
    const kept: HTMLRendererHandle[] = [];
    const meadow: Setup = () => {
      const hero = useHTML("world", "hero");
      hero.mount("meadow");
      kept.push(hero);
    };
    const { session, nav, after } = await game({ meadow, cave: drawing("cave", "world") });
    await after(nav.replace("cave"));
    const slot = session.container.querySelector("[data-gwen-slot]");
    const before = slot?.outerHTML;
    for (const hero of kept) late[call]?.(hero, session);
    expect(await after()).toEqual([`cave ${AT_ORIGIN}`]);
    expect(slot?.outerHTML).toBe(before);
  });

  it.each(LAYER_NAMES)("no slot is left in the layer %s when both have ended", async (layer) => {
    const { nav, after } = await game({ meadow: drawing("meadow", layer), cave: drawing("cave", layer), empty: () => {} });
    expect(await after(nav.replace("cave"))).toEqual([`cave ${AT_ORIGIN}`]);
    expect(await after(nav.replace("empty"))).toEqual([]);
  });
});

describe("two owners with the same key at the same time", () => {
  it.each(LAYER_NAMES)("a scene and its overlay have each their slot in the layer %s, the overlay in front", async (layer) => {
    const { nav, after } = await game({ meadow: drawing("meadow", layer) }, { modal: drawing("menu", layer) });
    expect(await after(nav.push("modal"))).toEqual([`meadow ${AT_ORIGIN}`, `menu ${AT_ORIGIN}`]);
    expect(await after(nav.back())).toEqual([`meadow ${AT_ORIGIN}`]);
  });

  it("a scene and its system have each their slot", async () => {
    const Tips = defineSystem(() => useHTML("hud", "hero").mount("tip"));
    const { after } = await game({
      meadow: () => {
        useHTML("hud", "hero").mount("meadow");
        useSystem(Tips());
      },
    });
    expect(await after()).toEqual(["meadow not placed", "tip not placed"]);
  });

  it("two actors have each their slot, and the end of the first one leaves the other", async () => {
    const session = await openSession();
    const Coin = defineActor((props: { name: string }) => useHTML("hud", "coin").mount(props.name));
    await session.handle.engine.use(Coin.plugin);
    await session.handle.advance(1, DT);
    const [coins] = session.handle.engine.run(() => withCleanup(() => useActor(Coin)));
    const first = coins.spawn({ name: "one" });
    coins.spawn({ name: "two" });
    expect(slots(session)).toEqual(["one not placed", "two not placed"]);
    coins.despawn(first);
    await session.handle.advance(2, DT);
    expect(slots(session)).toEqual(["two not placed"]);
  });

  it("one owner that asks twice for a key has one slot", async () => {
    const twice: Setup = () => {
      useHTML("hud", "hero").mount("first");
      useHTML("hud", "hero").mount("second");
    };
    const { nav, after } = await game({ meadow: twice, empty: () => {} });
    expect(await after()).toEqual(["second not placed"]);
    expect(await after(nav.replace("empty"))).toEqual([]);
  });
});

describe("the parts of an owner share its slot", () => {
  const status = (text: string): void => useHTML("hud", "status").mount(text);

  it("onEnter writes in the slot of its scene, also when a scene kept alive wakes", async () => {
    const town: Setup = () => {
      status("loading");
      onEnter(() => status("ready"));
    };
    const { nav, after } = await game({ town, shop: drawing("shop") }, { keepAlive: "town" });
    expect(await after()).toEqual(["ready not placed"]);
    expect(await after(nav.push("shop"))).toEqual([`shop ${AT_ORIGIN}`]);
    expect(await after(nav.back())).toEqual(["ready not placed"]);
  });

  it("a state writes in the slot of its actor, and not in the one of another actor", async () => {
    const session = await openSession();
    const moods = new Map<string, { go(mood: "calm" | "angry"): void }>();
    const Guard = defineActor(definePrefab([]), ({ name }: { name: string }) => {
      const say = (mood: string) => (): void => status(`${name} ${mood}`);
      say("spawns")();
      moods.set(name, useStates("calm", { calm: { enter: say("calm") }, angry: { enter: say("angry") } }));
    });
    await session.handle.engine.use(Guard.plugin);
    await session.handle.advance(1, DT);
    const [guards] = session.handle.engine.run(() => withCleanup(() => useActor(Guard)));
    const ann = guards.spawn({ name: "ann" });
    guards.spawn({ name: "bob" });
    await session.handle.advance(1, DT);
    expect(slots(session)).toEqual(["ann calm not placed", "bob calm not placed"]);
    moods.get("ann")?.go("angry");
    expect(slots(session)).toEqual(["bob calm not placed", "ann angry not placed"]);
    guards.despawn(ann);
    await session.handle.advance(2, DT);
    expect(slots(session)).toEqual(["bob calm not placed"]);
  });
});

it("each zone of a scene has its slot: the one that unloads leaves the next one and the scene", async () => {
  const focus = { x: 0, y: 0 };
  const zone = (name: string, x: number) =>
    defineZone(name, { area: { x, y: 0, width: 10, height: 10 }, setup: () => useHTML("hud", "sign").mount(name) });
  const world: Setup = () => {
    useHTML("hud", "sign").mount("world");
    // "entry" is also the name of the scope of `onEnter`.
    useZones([zone("entry", 0), zone("forest", 100)], { focus: () => focus, loadDistance: 95, unloadDistance: 95 });
  };
  const { after } = await game({ world });
  expect(await after()).toEqual(["world not placed", "entry not placed"]);
  focus.x = 50;
  expect(await after()).toEqual(["world not placed", "entry not placed", "forest not placed"]);
  focus.x = 200;
  expect(await after()).toEqual(["world not placed", "forest not placed"]);
});

/** The slot named `key`, when it is the only one of the page. */
function onlySlot({ container }: Session, key: string): Element {
  const [slot, ...others] = container.querySelectorAll("[data-gwen-slot]");
  if (slot?.getAttribute("data-gwen-slot") !== key || others.length > 0) throw new Error(`not one slot ${key}`);
  return slot;
}

describe("an owner that sleeps finds its slot again, not a second one", () => {
  it("a pooled actor given back then taken again", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    const drawn: HTMLRendererHandle[] = [];
    const Shot = defineActor(definePrefab([]), () => {
      const shot = useHTML("hud", "shot");
      shot.mount("first life");
      drawn.push(shot);
    });
    const Shots = defineActorPool(Shot, { size: 1 });
    await engine.use(Shot.plugin);
    await engine.use(Shots.plugin);
    await session.handle.advance(1, DT);
    const [pool] = engine.run(() => withCleanup(() => useActorPool(Shots)));
    const id = pool.acquire();
    await session.handle.advance(1, DT);
    const slot = onlySlot(session, "shot");
    pool.release(id);
    await session.handle.advance(1, DT);
    expect(pool.acquire()).toBe(id);
    drawn[0]?.mount("second life");
    await session.handle.advance(1, DT);
    expect([drawn.length, onlySlot(session, "shot") === slot, slot.textContent]).toEqual([1, true, "second life"]);
  });

  it("a scene kept alive under another one with the same key", async () => {
    const drawn: HTMLRendererHandle[] = [];
    const { session, nav, after } = await game(
      {
        town: () => {
          const hero = useHTML("hud", "hero");
          hero.mount("town");
          drawn.push(hero);
        },
        shop: drawing("shop"),
      },
      { keepAlive: "town" },
    );
    await after();
    const slot = onlySlot(session, "hero");
    expect(await after(nav.push("shop"))).toEqual(["town not placed", `shop ${AT_ORIGIN}`]);
    expect(slot.hasAttribute("hidden")).toBe(true);
    expect(await after(nav.back())).toEqual(["town not placed"]);
    drawn[0]?.mount("town again");
    expect([drawn.length, onlySlot(session, "hero") === slot, slot.textContent]).toEqual([1, true, "town again"]);
    expect(slot.hasAttribute("hidden")).toBe(false);
  });
});

describe("a call with no scene, actor or system", () => {
  it("in a plugin, the slot belongs to the plugin until it is removed", async () => {
    const { session, nav, after } = await game({ meadow: drawing("meadow"), empty: () => {} });
    const Overlay = definePlugin(() => ({
      name: "overlay",
      setup: () => useHTML("hud", "hero").mount("plugin"),
    }));
    await session.handle.engine.use(Overlay());
    expect(await after()).toEqual([`meadow ${AT_ORIGIN}`, "plugin not placed"]);
    expect(await after(nav.replace("empty"))).toEqual(["plugin not placed"]);
    await session.handle.engine.unuse("overlay");
    expect(await after()).toEqual([]);
  });

  it("in engine.run, the slot belongs to its key: every such call shares it, and no scene does", async () => {
    const { session, nav, after } = await game({ meadow: drawing("meadow"), empty: () => {} });
    const bare = (text: string) =>
      session.handle.engine.run(() => withCleanup(() => useHTML("hud", "hero").mount(text)));
    const [, end] = bare("one");
    bare("two");
    expect(await after()).toEqual([`meadow ${AT_ORIGIN}`, "two not placed"]);
    expect(await after(nav.replace("empty"))).toEqual(["two not placed"]);
    end();
    expect(await after()).toEqual([]);
  });
});

it("an actor whose key is its entity draws again when the place of the entity is used again", async () => {
  const session = await openSession();
  const used: number[] = [];
  const Coin = defineActor((props: { name: string }) => {
    const at = entityIndex(useEntityId());
    used.push(at);
    useHTML("hud", String(at)).mount(props.name);
  });
  await session.handle.engine.use(Coin.plugin);
  const [coins] = session.handle.engine.run(() => withCleanup(() => useActor(Coin)));
  coins.despawn(coins.spawn({ name: "old" }));
  await session.handle.advance(2, DT);
  coins.spawn({ name: "new" });
  await session.handle.advance(2, DT);
  expect(used[1]).toBe(used[0]);
  expect(slots(session)).toEqual(["new not placed"]);
  expect(session.container.querySelector("[data-gwen-slot]")?.getAttribute("data-gwen-slot")).toBe(String(used[0]));
});

describe("unmount", () => {
  it("gives back the element of the game: it is in no slot", async () => {
    const session = await openSession();
    const [hero] = session.handle.engine.run(() => withCleanup(() => useHTML("hud", "hero")));
    const element = document.createElement("b");
    hero.mount(element);
    expect(element.parentElement?.getAttribute("data-gwen-slot")).toBe("hero");
    hero.unmount();
    expect(element.parentElement).toBe(null);
  });

  it("the end of a handle whose viewport is gone asks for no slot, so nothing is said", async () => {
    const said: string[] = [];
    const logger = { providers: [{ handle: ({ message }: { message: string }) => void said.push(message) }], minLevel: "warn" } as const;
    const session = await openSession({}, true, undefined, { logger });
    const [, end] = session.handle.engine.run(() => withCleanup(() => useHTML("world", "hero").mount("hero")));
    await session.handle.advance(1, DT);
    session.handle.engine.inject("viewportManager").remove("main");
    end();
    expect(said.filter((message) => message.includes("suspended layer"))).toEqual([]);
  });
});
