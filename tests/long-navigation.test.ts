// The pictures of a navigation that lasts, and of a `push` that leaves a `keepAlive` scene (#74), DOM level.
// Real engine, real scenes, real render host, real plugin. What Chromium paints is in tests/e2e/levels.pw.ts.
import { afterEach, describe, expect, it } from "vitest";
import { onCleanup, withCleanup } from "#gwen/core";
import { defineActor, defineActorPool, definePrefab, useActor, useActorPool, useEntityId } from "#gwen/actor";
import { defineScene, onEnter, onExit, onPreload, onTransitionExit, useScenes, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { defineZone, useZones } from "#gwen/zone";
import { startScenes } from "@gwenjs/core/testing";
import { definePlugin } from "@gwenjs/kit/plugin";
import type { EntityId, GwenSceneOptions } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { useBox } from "../src/visual.js";
import { camera, closeSessions, inner, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";

/** The gate of the game under test. Closed only once the game runs: neither its start nor its end waits. */
const gate = { closed: false, free: (): void => {}, fail: (error: Error): void => void error };
const held = (): Promise<void> | void => {
  if (gate.closed) return new Promise<void>((free, fail) => Object.assign(gate, { free, fail }));
};

afterEach(async () => {
  gate.closed = false;
  gate.free();
  await closeSessions();
});

const FULL = { x: 0, y: 0, width: 1, height: 1 };
const HALF = { x: 0, y: 0, width: 0.5, height: 1 };
const slotsOf = ({ container }: Session, layer: string): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(`[data-gwen-layer="renderer:html:${layer}"] [data-gwen-slot]`),
];
const shows = ({ style, hidden }: HTMLElement): boolean => !hidden && style.visibility !== "hidden" && style.display !== "none";
/** What the browser paints of a layer now: the texts of the slots that are not hidden. */
const texts = (session: Session, layer = "world"): string =>
  slotsOf(session, layer).filter(shows).map((slot) => slot.textContent).join(" ");
/** The browser paints when no promise is left to run. */
const settle = () => new Promise((done) => setTimeout(done, 0));

/** Where a navigation from `meadow` to `cave` can wait for `held`. */
type Wait = "onPreload" | "onTransitionExit" | "onExit" | "onEnter";
const WAITS: readonly (readonly [Wait, "meadow" | "cave"])[] = [["onPreload", "cave"], ["onTransitionExit", "meadow"], ["onExit", "meadow"]];

interface Asked {
  /** Where the navigation waits, and in which scene. */
  readonly wait?: readonly [Wait, string];
  /** The options of a scene, by its name. */
  readonly scenes?: Readonly<Record<string, GwenSceneOptions>>;
  readonly renderer?: Partial<HTMLRendererPluginOptions>;
  /** More to run in the factory of a scene. */
  readonly also?: (name: string, session: Session) => void;
  /** The scenes that draw. The first one starts. */
  readonly names?: readonly string[];
  /** Runs before the renderer is installed. */
  readonly first?: Parameters<typeof openSession>[4];
}

/**
 * A game on its scene `meadow`, with a scene `cave`, or the ones of `names`. Each one draws in its factory a wall that the
 * game places, a hero that follows an entity, and a text on the screen. Its camera is set in `onEnter`.
 * `empty` draws nothing, and `menu` is a modal overlay that writes "menu" in the world.
 */
async function game({ wait, scenes = {}, renderer, also, names = ["meadow", "cave"], first }: Asked = {}) {
  const session = await openSession(renderer, true, 60, { scenes: true }, first);
  const { engine } = session.handle;
  const scene = (name: string, x: number) =>
    defineScene(
      name,
      () => {
        const id = spawnAt(session, x);
        onCleanup(() => engine.destroyEntity(id));
        const wall = useHTML("world", "wall");
        wall.mount(`${name}:wall`);
        wall.syncWorldPosition(x, 0);
        const hero = useHTML("world", "hero");
        hero.mount(`${name}:hero`);
        hero.follow(id);
        useHTML("hud", "score").mount(`${name}:score`);
        if (wait?.[1] === name) ({ onPreload, onTransitionExit, onExit, onEnter })[wait[0]](held);
        onEnter(() => engine.inject("cameraManager").set("main", camera(x, 0)));
        also?.(name, session);
      },
      scenes[name] ?? {},
    );
  const menu = defineScene("menu", () => {
    const title = useHTML("world", "title");
    title.mount("menu");
    title.syncWorldPosition(1, 1);
  }, { overlay: "modal" });
  const all = [...names.map((name, i) => scene(name, 100 + 400 * i)), defineScene("empty", () => {}, scenes.empty ?? {}), menu];
  await startScenes(engine, (registry) => all.forEach((one) => registry.register(one)), "meadow");
  await session.handle.advance(4, 1 / 60);
  gate.closed = true;
  const nav = engine.run(() => useScenes());
  /** What `look` reads on the next `count` pictures, at `fps`. A navigation just asked has started. */
  const pictures = async (count: number, look = () => texts(session), fps = 60): Promise<string[]> => {
    const seen: string[] = [];
    await settle();
    for (let i = 0; i < count; i += 1) {
      await session.handle.advance(1, 1 / fps);
      await settle();
      seen.push(look());
    }
    return seen;
  };
  return { session, engine, nav, pictures };
}

const [MEADOW, CAVE] = ["meadow:wall meadow:hero", "cave:wall cave:hero"];
/** `seen` without the pictures that are like the one before. */
const changes = (seen: readonly string[]): string[] => seen.filter((one, i) => one !== seen[i - 1]);

describe("a navigation that lasts several pictures", () => {
  for (const [hook, holder] of WAITS)
    for (const fps of [60, 144])
      it(`held by an async ${hook}, at ${fps} pictures a second: the old level stays alone, then the two change on one picture`, async () => {
        const { session, nav, pictures } = await game({ wait: [hook, holder] });
        // A picture with no step still has the camera of the old scene: what a new one shows is read at 60 only.
        const view = () => (fps === 60 ? ` ${inner(session.container, "world").style.transform}` : "");
        const look = () => `${texts(session)}${view()}`;
        const old = look();
        const moving = nav.replace("cave");
        expect(await pictures(5, look, fps)).toEqual(Array.from({ length: 5 }, () => old));
        gate.free();
        await expect(moving).resolves.toMatchObject({ ok: true });
        await settle();
        expect(changes([look(), ...(await pictures(4, look, fps))])).toEqual([old, `${CAVE}${fps === 60 ? " translate(-100px, 300px) scale(1)" : ""}`]);
      });

  it("a back that lasts: the same", async () => {
    const { nav, pictures } = await game({ wait: ["onPreload", "meadow"] });
    await nav.push("cave");
    await pictures(2);
    const moving = nav.back();
    expect(await pictures(3)).toEqual([CAVE, CAVE, CAVE]);
    gate.free();
    await moving;
    expect(changes(await pictures(3))).toEqual([MEADOW]);
  });

  it("what the old level draws meanwhile shows on the next picture", async () => {
    let dig = (): void => {};
    const { nav, pictures } = await game({
      wait: ["onPreload", "cave"],
      also: (name) => {
        const coin = useHTML("world", "coin");
        if (name === "meadow") dig = () => (coin.mount("meadow:coin"), coin.syncWorldPosition(1, 1));
      },
    });
    const moving = nav.replace("cave");
    await pictures(2);
    dig();
    expect(await pictures(1)).toEqual([`${MEADOW} meadow:coin`]);
    gate.free();
    await moving;
    expect(changes(await pictures(2))).toEqual([CAVE]);
  });

  it("the layer of the screen is as before: the text of the next scene shows during its preload", async () => {
    const { session, nav, pictures } = await game({ wait: ["onPreload", "cave"] });
    const moving = nav.replace("cave");
    expect(await pictures(2, () => texts(session, "hud"))).toEqual(["meadow:score cave:score", "meadow:score cave:score"]);
    gate.free();
    await moving;
    expect(texts(session, "hud")).toBe("cave:score");
  });

  for (const overlay of ["modal", "passthrough"] as const)
    it(`a ${overlay} overlay replaces nothing: it shows during its own preload, over the level`, async () => {
      const { nav, pictures } = await game({ wait: ["onPreload", "cave"], scenes: { cave: { overlay } } });
      const moving = nav.push("cave");
      expect(await pictures(2)).toEqual([`${MEADOW} ${CAVE}`, `${MEADOW} ${CAVE}`]);
      gate.free();
      await moving;
      expect(await pictures(1)).toEqual([`${MEADOW} ${CAVE}`]);
      await nav.back();
      expect(changes(await pictures(2))).toEqual([MEADOW]);
    });

  it("with an overlay open: it closes first, and the old level stays alone until it is left", async () => {
    const { nav, pictures } = await game({ wait: ["onExit", "meadow"] });
    await nav.push("menu");
    expect(await pictures(1)).toEqual([`${MEADOW} menu`]);
    const moving = nav.replace("cave");
    expect((await pictures(3)).slice(1)).toEqual([MEADOW, MEADOW]);
    gate.free();
    await moving;
    expect(changes(await pictures(2))).toEqual([CAVE]);
  });

  it("a scene that replaces itself is left before it loads: what its factory draws shows at once", async () => {
    let dig = (): void => {};
    const { nav, pictures } = await game({
      wait: ["onTransitionExit", "meadow"],
      also: () => {
        onPreload(() => (gate.closed ? held() : undefined));
        const coin = useHTML("world", "coin");
        dig = () => (coin.mount("meadow:coin"), coin.syncWorldPosition(1, 1));
      },
    });
    const moving = nav.replace("meadow");
    dig();
    expect(await pictures(1)).toEqual([`${MEADOW} meadow:coin`]);
    gate.free();
    expect(changes(await pictures(3))).toEqual([MEADOW]);
    gate.free();
    await moving;
  });

  it("an actor of the old level that is despawned during the transition goes with the picture of its despawn", async () => {
    const Coin = defineActor(() => {
      const coin = useHTML("world", "coin");
      coin.mount("meadow:coin");
      coin.syncWorldPosition(1, 1);
    });
    let take = (): void => {};
    const { session, nav, pictures } = await game({
      wait: ["onTransitionExit", "meadow"],
      also: (name) => {
        if (name !== "meadow") return;
        const coins = useActor(Coin);
        onEnter(() => {
          const id = coins.spawn();
          take = () => coins.despawn(id);
        });
      },
    });
    const moving = nav.replace("cave");
    expect(await pictures(1)).toEqual([`${MEADOW} meadow:coin`]);
    take();
    expect(texts(session)).toBe(MEADOW);
    gate.free();
    await moving;
  });

  it("a region set meanwhile moves the old level on the next picture", async () => {
    const { session, engine, nav, pictures } = await game({ wait: ["onPreload", "cave"] });
    const width = () => inner(session.container, "world").parentElement?.style.width ?? "";
    const moving = nav.replace("cave");
    expect(await pictures(2, width)).toEqual(["800px", "800px"]);
    engine.inject("viewportManager").set("main", HALF);
    expect(await pictures(1, () => `${width()} ${texts(session)}`)).toEqual([`400px ${MEADOW}`]);
    engine.inject("viewportManager").set("main", FULL);
    gate.free();
    await moving;
  });
});

describe("a navigation that does not end leaves no slot hidden", () => {
  for (const [hook, holder] of WAITS.slice(0, 2))
    it(`an async ${hook} that fails: the old level stays, and the next navigation shows the new one`, async () => {
      const { session, nav, pictures } = await game({ wait: [hook, holder] });
      const moving = nav.replace("cave").catch(() => "failed");
      expect(await pictures(2)).toEqual([MEADOW, MEADOW]);
      gate.fail(new Error("no"));
      expect(await moving).toBe("failed");
      expect([...(await pictures(2)), slotsOf(session, "world").length]).toEqual([MEADOW, MEADOW, 2]);
      const again = nav.replace("cave");
      await pictures(2);
      gate.free();
      await again;
      expect(await pictures(2)).toEqual([CAVE, CAVE]);
    });

  it("one that another navigation takes over: the scene that loaded is gone, and it shows the next time", async () => {
    const { session, nav, pictures } = await game({ wait: ["onPreload", "cave"] });
    const first = nav.replace("cave");
    await pictures(2);
    const second = nav.replace("meadow");
    gate.free();
    await expect(first).resolves.toEqual({ ok: false, reason: "superseded" });
    await expect(second).resolves.toMatchObject({ ok: true });
    expect([...(await pictures(2)), slotsOf(session, "world").length]).toEqual([MEADOW, MEADOW, 2]);
    const third = nav.replace("cave");
    await pictures(2);
    gate.free();
    await third;
    expect(await pictures(2)).toEqual([CAVE, CAVE]);
  });

  it("a scene that fails to enter: the old level is back, whole", async () => {
    const { nav, pictures } = await game({
      wait: ["onPreload", "cave"],
      also: (name) => name === "cave" && onEnter(() => Promise.reject(new Error("no"))),
    });
    const moving = nav.replace("cave").catch(() => "failed");
    await pictures(2);
    gate.free();
    expect(await moving).toBe("failed");
    expect(changes(await pictures(3))).toEqual([MEADOW]);
  });
});

/** Each owner that a level can have draws. `slow` waits in its `onEnter`. */
const draw = (key: string, text: string) => {
  const slot = useHTML("world", key);
  slot.mount(text);
  slot.syncWorldPosition(1, 1);
};
const Crab = defineActor((props: { name: string }) => draw("crab", `${props.name}:crab`));
const pools = new Map(
  ["meadow", "cave", "lake"].map((name) => {
    const Shell = defineActor(`Shell of ${name}`, definePrefab([]), () => draw("shell", `${name}:shell`));
    return [name, defineActorPool(Shell, { size: 1 })];
  }),
);
const owners = (slow?: string) => (name: string) => {
  // By name: the engine installs one system of a name.
  useSystem(defineSystem(`wind of ${name}`, () => draw("wind", `${name}:wind`))());
  const crabs = useActor(Crab);
  const shells = pools.get(name);
  const pool = shells && useActorPool(shells);
  let made = false;
  onEnter(() => {
    draw("flag", `${name}:flag`);
    if (!made) {
      crabs.spawn({ name });
      pool?.acquire();
    }
    made = true;
    if (name === slow) return held();
  });
};
const sorted = (session: Session): string => texts(session).split(" ").sort().join(" ");
const whole = (name: string): string => ["crab", "flag", "hero", "shell", "wall", "wind"].map((key) => `${name}:${key}`).join(" ");

describe("a scene that fails to enter late, after some pictures", () => {
  for (const [what, go, kept, from, fails] of [
    ["a replace", "replace", false, "meadow", "cave"],
    ["a push from a kept scene", "push", true, "meadow", "cave"],
    ["a back to a kept scene", "back", true, "cave", "meadow"],
  ] as const)
    it(`${what}: from the scene that failed, whole, to the old level, whole, with its camera`, async () => {
      const { session, nav, pictures } = await game({ scenes: { meadow: { keepAlive: kept } }, also: owners(fails) });
      const look = () => `${sorted(session)} ${inner(session.container, "world").style.transform}`;
      const view = (name: string) => `${whole(name)} translate(${name === "meadow" ? 300 : -100}px, 300px) scale(1)`;
      if (go === "back") await nav.push("cave");
      expect((await pictures(3, look)).at(-1)).toBe(view(from));
      const moving = (go === "back" ? nav.back() : nav[go](fails)).catch(() => "failed");
      const seen = await pictures(4, look);
      expect(seen.at(-1)).toBe(view(fails));
      gate.fail(new Error("no"));
      expect(await moving).toBe("failed");
      await settle();
      seen.push(look(), ...(await pictures(3, look)));
      expect(changes(seen.slice(3))).toEqual([view(fails), view(from)]);
    });

  /** From `meadow`, `cave` fails to enter after two pictures. Gives what `look` reads from then on. */
  const failed = async ({ session, nav, pictures }: Awaited<ReturnType<typeof game>>, go: "push" | "replace", look = () => texts(session)) => {
    const moving = nav[go]("cave").catch(() => "failed");
    await pictures(2);
    gate.fail(new Error("no"));
    await settle();
    const seen = [look(), ...(await pictures(2, look))];
    gate.free();
    expect(await moving).toBe("failed");
    return seen;
  };

  it("a kept level that enters again slowly shows at once", async () => {
    let entries = 0;
    const played = await game({
      scenes: { meadow: { keepAlive: true } },
      also: (name) => onEnter(() => (name === "cave" || (entries += 1) > 1 ? held() : undefined)),
    });
    expect(changes(await failed(played, "push"))).toEqual([MEADOW]);
    expect(entries).toBe(2);
  });

  it("the boxes of the old level are in their order at once", async () => {
    const Box = defineActor(({ color, order }: { color: `#${string}`; order: number }) => void (useEntityId(), useBox({ w: 1, h: 1, color, order })));
    const played = await game({
      wait: ["onEnter", "cave"],
      also: (name) => {
        if (name !== "meadow") return;
        const boxes = useActor(Box);
        onEnter(() => {
          boxes.spawn({ color: "#ff0000", order: 5 }, { at: [0, 0] });
          boxes.spawn({ color: "#0000ff", order: 1 }, { at: [0, 0] });
        });
      },
    });
    const look = () => slotsOf(played.session, "gwen:visual").filter(shows).map((slot) => slot.querySelector("div")?.style.background).join(" ");
    expect(changes(await failed(played, "replace", look))).toEqual(["#0000ff #ff0000"]);
  });
});

describe("navigations with no picture between them", () => {
  it("a kept level that the second one drops: the last level shows at once", async () => {
    const pond = defineZone("pond", { area: { x: 0, y: 0, width: 10, height: 10 }, setup: () => draw("pond", "pond") });
    const { session, nav, pictures } = await game({
      names: ["meadow", "cave", "lake"],
      scenes: { meadow: { keepAlive: true } },
      also: (name) => {
        owners()(name);
        if (name === "meadow") useZones([pond], { focus: () => ({ x: 0, y: 0 }), loadDistance: 5, unloadDistance: 5 });
      },
    });
    expect(texts(session)).toContain("pond");
    await nav.push("cave");
    await nav.replace("lake", undefined, { clearHistory: true });
    await settle();
    const look = () => sorted(session);
    expect(changes([look(), ...(await pictures(2, look))])).toEqual([whole("lake")]);
    expect(slotsOf(session, "world").length).toBe(6);
  });

  it("more kept levels than the engine keeps: the last one shows at once", async () => {
    const names = ["meadow", "a", "b", "c", "d", "e"];
    const scenes = Object.fromEntries(names.map((name) => [name, { keepAlive: true }]));
    const { session, nav, pictures } = await game({ names, scenes });
    for (const name of names.slice(1)) await nav.push(name);
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual(["e:wall e:hero"]);
  });
});

describe("what ends with no navigation is gone at once", () => {
  it("an actor that outlives the scene it was spawned in", async () => {
    const Player = defineActor(() => {
      const player = useHTML("world", "player");
      player.mount("player");
      player.syncWorldPosition(1, 1);
    });
    let spawn = (): void => {};
    const { session, engine, nav, pictures } = await game({ also: (name) => name === "cave" && onEnter(() => spawn()) });
    await engine.use(Player.plugin);
    const [players] = engine.run(() => withCleanup(() => useActor(Player)));
    let id: EntityId | undefined;
    spawn = () => void (id = players.spawn());
    await nav.replace("cave");
    await pictures(2);
    await nav.replace("meadow");
    expect((await pictures(2)).at(-1)?.split(" ").sort()).toEqual(["meadow:hero", "meadow:wall", "player"]);
    if (id !== undefined) players.despawn(id);
    expect(texts(session)).toBe(MEADOW);
    // It is the past at the next picture: a later level comes with its own picture, as any other.
    await nav.replace("empty");
    await pictures(2);
    await nav.replace("cave");
    expect(texts(session)).toBe("");
  });

  for (const verb of ["replace", "push"] as const)
    it(`an actor despawned just before a ${verb}: the rest of its level stays whole until the next picture`, async () => {
      let take = (): void => {};
      const { session, nav, pictures } = await game({
        scenes: { meadow: { keepAlive: true } },
        also: (name) => {
          const crabs = useActor(Crab);
          if (name === "meadow") onEnter(() => {
            take = () => crabs.despawnAll();
            crabs.spawn({ name });
          });
        },
      });
      await pictures(1);
      expect(texts(session)).toBe(`${MEADOW} meadow:crab`);
      take();
      await nav[verb]("cave");
      await settle();
      expect(changes([texts(session), ...(await pictures(2))])).toEqual([MEADOW, CAVE]);
    });

  for (const [when, wait, holder] of [["after a navigation that failed", "onPreload", "cave"], ["during a transition", "onTransitionExit", "meadow"], ["during an exit", "onExit", "meadow"]] as const)
    it(`the framework content of an engine that stops, ${when}: the later plugins still run`, async () => {
      const told: string[] = [];
      const renderFn = (content: unknown) => {
        const { text } = Object(content);
        return () => void told.push(`clean ${text}`);
      };
      const { engine, nav, pictures } = await game({
        wait: [wait, holder],
        renderer: { renderFn },
        also: (name) => {
          if (name !== "meadow") return;
          useHTML("world", "sign").mount({ text: "factory" });
          onEnter(() => useHTML("world", "flag").mount({ text: "enter" }));
        },
      });
      await engine.use(definePlugin(() => ({ name: "later", setup() {}, teardown: () => void told.push("later is down") }))());
      const moving = nav.replace("cave").catch(() => "failed");
      await pictures(2);
      if (wait === "onPreload") {
        gate.fail(new Error("no"));
        expect(await moving).toBe("failed");
      }
      gate.closed = false;
      const { free } = gate;
      await engine.stop();
      expect([told.slice(0, 2).sort(), told.slice(2)]).toEqual([["clean enter", "clean factory"], ["later is down"]]);
      free();
      await moving;
    });
});

describe("a listener told before the renderer", () => {
  it("that is slow on scene:sleep, when a scene that draws nothing sleeps: the next level shows once it is in", async () => {
    let end = (): void => {};
    const { nav, pictures } = await game({
      scenes: { empty: { keepAlive: true } },
      first: (engine) => void engine.hooks.hook("scene:sleep", () => new Promise<void>((done) => (end = done))),
    });
    await nav.replace("empty");
    await nav.push("cave");
    expect(changes(await pictures(3))).toEqual([CAVE]);
    end();
  });

  it("that is slow on scene:sleep, with a next level that enters slowly: that level shows on the next picture", async () => {
    let end = (): void => {};
    const { nav, pictures } = await game({
      scenes: { meadow: { keepAlive: true } },
      wait: ["onEnter", "cave"],
      first: (engine) => void engine.hooks.hook("scene:sleep", () => new Promise<void>((done) => (end = done))),
    });
    const moving = nav.push("cave");
    expect(changes(await pictures(3))).toEqual([CAVE]);
    gate.free();
    await moving;
    end();
  });

  it("whose transition is cut by the engine: the next level shows, and what it draws after the late end too", async () => {
    let end = (): void => {};
    let dig = (): void => {};
    const { session, nav, pictures } = await game({
      first: (engine) => void engine.hooks.hook("scene:transition:leave", () => new Promise<void>((done) => (end = done))),
      also: () => {
        const coin = useHTML("world", "coin");
        dig = () => (coin.mount("coin"), coin.syncWorldPosition(1, 1));
      },
    });
    const moving = nav.replace("cave");
    await pictures(2);
    await session.handle.advance(310, 1 / 60);
    await moving;
    expect(changes(await pictures(2))).toEqual([CAVE]);
    end();
    await settle();
    dig();
    expect(changes(await pictures(2))).toEqual([`${CAVE} coin`]);
  });
});

describe("a push that leaves a keepAlive scene", () => {
  const kept = { scenes: { meadow: { keepAlive: true } } } as const;
  const hiddenOf = (session: Session) => slotsOf(session, "world").filter((slot) => slot.hidden).map((slot) => slot.textContent);

  for (const fps of [60, 144])
    it(`at ${fps} pictures a second: no empty picture, there and back, and its slots stay in the page`, async () => {
      const { session, nav, pictures } = await game(kept);
      const own = slotsOf(session, "world");
      const seen: string[] = [texts(session)];
      for (const move of [() => nav.push("cave"), () => nav.back()]) {
        await move();
        await settle();
        seen.push(texts(session), ...(await pictures(4, undefined, fps)));
        // Hidden behind the cave, then shown again: the same elements, with what they hold.
        expect(own.map((slot) => [slot.isConnected, slot.textContent, slot.hidden])).toEqual(
          ["meadow:wall", "meadow:hero"].map((text) => [true, text, seen.at(-1) === CAVE]),
        );
      }
      expect(changes(seen)).toEqual([MEADOW, CAVE, MEADOW]);
    });

  it("that lasts (an async onExit): the kept level stays alone, then the two change on one picture", async () => {
    const { session, nav, pictures } = await game({ ...kept, wait: ["onExit", "meadow"] });
    const moving = nav.push("cave");
    expect(await pictures(3)).toEqual([MEADOW, MEADOW, MEADOW]);
    gate.free();
    await moving;
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual([MEADOW, CAVE]);
    expect(hiddenOf(session)).toEqual(["meadow:wall", "meadow:hero"]);
  });

  for (const from of ["meadow", "empty"])
    it(`whose next scene enters slowly: that scene shows once the kept one (${from}) sleeps`, async () => {
      const { nav, pictures } = await game({ scenes: { [from]: { keepAlive: true } }, wait: ["onEnter", "cave"] });
      if (from === "empty") await nav.replace("empty");
      const moving = nav.push("cave");
      expect(changes(await pictures(3))).toEqual([CAVE]);
      gate.free();
      await moving;
    });

  it("to a scene that draws nothing: a region set before the next picture does not move the kept level", async () => {
    const { session, engine, nav, pictures } = await game(kept);
    const look = () => `${texts(session)} ${inner(session.container, "world").parentElement?.style.width}`;
    await nav.push("empty");
    engine.inject("viewportManager").set("main", HALF);
    expect([look(), ...(await pictures(1, look))]).toEqual([`${MEADOW} 800px`, " 400px"]);
  });

  it("takes no click between the push and the next picture, and takes them again after the back", async () => {
    const { session, nav, pictures } = await game(kept);
    let clicks = 0;
    const [wall] = slotsOf(session, "world");
    wall?.firstChild?.addEventListener("click", () => (clicks += 1));
    const click = () => wall?.firstChild?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await nav.push("cave");
    expect([wall && shows(wall), wall?.hasAttribute("inert")]).toEqual([true, true]);
    click();
    expect(clicks).toBe(0);
    await pictures(1);
    await nav.back();
    await pictures(1);
    click();
    expect([clicks, wall?.hasAttribute("inert")]).toEqual([1, false]);
  });

  it("keeps the content of a framework: not cleaned by the push, nor by the back", async () => {
    let cleaned = 0;
    const renderFn = (content: unknown, container: HTMLElement) => {
      container.textContent = String(Reflect.get(Object(content), "text"));
      return () => void (cleaned += 1);
    };
    const { session, nav, pictures } = await game({
      ...kept,
      renderer: { renderFn },
      also: (name) => {
        if (name !== "meadow") return;
        const sign = useHTML("world", "sign");
        sign.mount({ text: "meadow:sign" });
        sign.syncWorldPosition(1, 1);
      },
    });
    await nav.push("cave");
    await pictures(2);
    expect([texts(session), cleaned]).toEqual([CAVE, 0]);
    await nav.back();
    expect(changes(await pictures(2))).toEqual([`${MEADOW} meadow:sign`]);
    expect(cleaned).toBe(0);
  });

  it("what its onEnter drew stays until the next picture too, then goes, and comes back whole", async () => {
    const { session, nav, pictures } = await game({
      ...kept,
      also: (name) =>
        name === "meadow" &&
        onEnter(() => {
          const flag = useHTML("world", "flag");
          flag.mount("meadow:flag");
          flag.syncWorldPosition(1, 1);
        }),
    });
    const whole = `${MEADOW} meadow:flag`;
    expect(texts(session)).toBe(whole);
    await nav.push("cave");
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual([whole, CAVE]);
    expect(hiddenOf(session)).toEqual(["meadow:wall", "meadow:hero"]);
    await nav.back();
    await settle();
    expect(changes([texts(session), ...(await pictures(2))])).toEqual([CAVE, whole]);
  });

  it("that fails: the kept level stays, whole and awake", async () => {
    const { session, nav, pictures } = await game({
      ...kept,
      also: (name) => name === "cave" && onEnter(() => Promise.reject(new Error("no"))),
    });
    await expect(nav.push("cave")).rejects.toThrow("no");
    await settle();
    expect(changes([texts(session), ...(await pictures(3))])).toEqual([MEADOW]);
    expect(slotsOf(session, "world").map((slot) => slot.hasAttribute("inert"))).toEqual([false, false]);
  });

  it("a box is as the slots: on the picture of the push still, hidden with the next one", async () => {
    const Crate = defineActor(() => void (useEntityId(), useBox({ w: 10, h: 10, color: "#123" })));
    const { session, nav, pictures } = await game({
      ...kept,
      also: (name) => {
        if (name !== "meadow") return;
        const crates = useActor(Crate);
        let made = false;
        onEnter(() => {
          if (!made) crates.spawn({ at: [0, 0] });
          made = true;
        });
      },
    });
    const boxes = () => String(slotsOf(session, "gwen:visual").filter(shows).length);
    const both = () => `${texts(session)} ${boxes()}`;
    const seen = [...(await pictures(2, both))];
    for (const move of [() => nav.push("cave"), () => nav.back()]) {
      await move();
      await settle();
      seen.push(both(), ...(await pictures(2, both)));
    }
    expect(changes(seen)).toEqual([`${MEADOW} 1`, `${CAVE} 0`, `${MEADOW} 1`]);
  });
});
