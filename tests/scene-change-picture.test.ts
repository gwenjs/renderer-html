// The pictures between two scenes (#74), DOM level. Real engine, real scenes, real render host, real plugin.
// What Chromium paints is in tests/e2e/levels.pw.ts.
import { afterEach, describe, expect, it } from "vitest";
import { onCleanup, withCleanup } from "#gwen/core";
import { defineActor, useActor } from "#gwen/actor";
import { defineScene, onEnter, onExit, onPreload, onTransitionExit, useScenes } from "#gwen/scene";
import { CameraCorePlugin, OrthographicCameraPrefab, useCamera } from "@gwenjs/camera-core";
import { startScenes } from "@gwenjs/core/testing";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { camera, closeSessions, inner, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const DT = 1 / 60;
const FULL = { x: 0, y: 0, width: 1, height: 1 };

const slots = ({ container }: Session): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>('[data-gwen-layer="renderer:html:world"] [data-gwen-slot]'),
];
/** What the browser paints of the world now: the texts of the slots that are not hidden. */
const world = (session: Session): string =>
  slots(session)
    .filter((slot) => slot.style.visibility !== "hidden" && slot.style.display !== "none")
    .map((slot) => slot.textContent)
    .join(" ");
/** The browser paints when no promise is left to run. */
const settle = () => new Promise((done) => setTimeout(done, 0));

const MEADOW = "meadow:wall meadow:hero";
const CAVE = "cave:wall cave:hero";
/** Content that a framework draws, for `renderFn`. */
const drawn = (text: string) => ({ text });
const renderFn = (content: unknown, container: HTMLElement) => {
  container.textContent = String(Reflect.get(Object(content), "text"));
  return () => void (container.textContent = "");
};

/**
 * A game with two levels and an empty scene, on its first level. Each level has its camera, a wall that
 * the game places, and a hero that follows an entity. `entering` runs in the `onEnter` of the cave.
 */
async function levels(options: Partial<HTMLRendererPluginOptions> = {}, entering?: (session: Session) => void | Promise<void>) {
  const session = await openSession(options, true, 60, { scenes: true });
  const { engine } = session.handle;
  const heroes: HTMLRendererHandle[] = [];
  const level = (name: string, x: number) =>
    defineScene(name, () => {
      const id = spawnAt(session, x);
      onCleanup(() => engine.destroyEntity(id));
      const wall = useHTML("world", "wall");
      const hero = useHTML("world", "hero");
      heroes.push(hero);
      const content = (text: string): unknown => (options.renderFn ? drawn(text) : text);
      wall.mount(content(`${name}:wall`));
      wall.syncWorldPosition(x, 0);
      hero.mount(content(`${name}:hero`));
      onEnter(() => {
        engine.inject("cameraManager").set("main", camera(x, 0));
        hero.follow(id);
        if (name === "cave") return entering?.(session);
      });
    });
  await startScenes(
    engine,
    (registry) => [level("meadow", 100), level("cave", 500), defineScene("empty", () => {})].forEach((one) => registry.register(one)),
    "meadow",
  );
  await session.handle.advance(4, DT);
  const nav = engine.run(() => useScenes());
  /** The next pictures, `scene` being asked in the first update, as a door does. */
  const pictures = async (scene: "cave" | "meadow" | "empty", fps = 60): Promise<string[]> => {
    const stop = engine.hooks.hook("engine:update", () => {
      stop();
      void nav.replace(scene);
    });
    const seen: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      await session.handle.advance(1, 1 / fps);
      await settle();
      seen.push(world(session));
    }
    return seen;
  };
  return { session, engine, nav, pictures, heroes };
}

describe("a change of scene", () => {
  for (const [content, options] of [["html", {}], ["framework content", { renderFn }]] as const)
    it(`at 60 pictures a second, with ${content}: each picture has the old level or the new one, whole`, async () => {
      const { pictures } = await levels(options);
      const [first, ...next] = await pictures("cave");
      expect([first, ...new Set(next)]).toEqual([MEADOW, CAVE]);
      expect([...new Set(await pictures("meadow"))]).toEqual([CAVE, MEADOW]);
    });

  it("at 144 pictures a second: each picture has the old level or the new one, whole, whatever the time left to the next step", async () => {
    const { session, pictures } = await levels();
    const changes: string[] = [];
    // 144 pictures have 60 steps: the time left to the next step comes back every 12 pictures. 13 by change see them all.
    for (let change = 0; change < 12; change += 1) {
      const seen = [world(session), ...(await pictures(change % 2 === 0 ? "cave" : "meadow", 144))];
      changes.push(seen.filter((one, i) => one !== seen[i - 1]).join(" > "));
      await session.handle.advance(5, 1 / 144);
    }
    const [there, back] = [`${MEADOW} > ${CAVE}`, `${CAVE} > ${MEADOW}`];
    expect(changes).toEqual(Array.from({ length: 12 }, (_, change) => (change % 2 === 0 ? there : back)));
  });

  it("an old level of html stays in the page until the render of the next picture, also when an update waits", async () => {
    const { session, engine, nav } = await levels();
    await nav.replace("cave");
    const seen: string[] = [];
    engine.hooks.hook("engine:update", async () => {
      await settle();
      seen.push(world(session));
    });
    await session.handle.advance(1, DT);
    expect([seen[0], world(session)]).toEqual([MEADOW, CAVE]);
  });

  // What the factory of the next scene draws is in tests/long-navigation.test.ts.
  it.each([["onPreload", "cave"], ["onTransitionExit", "meadow"], ["onExit", "meadow"]] as const)(
    "a navigation held by an async %s, both levels being drawn in onEnter: never none, never both",
    async (hook, holder) => {
      const session = await openSession({}, true, 60, { scenes: true });
      const { engine } = session.handle;
      let free = (): void => {};
      const wait = (): Promise<void> => new Promise((done) => (free = done));
      const level = (name: string) =>
        defineScene(name, () => {
          if (name === holder) ({ onPreload, onTransitionExit, onExit })[hook](wait);
          onEnter(() => {
            const wall = useHTML("world", "wall");
            wall.mount(name);
            wall.syncWorldPosition(1, 1);
          });
        });
      await startScenes(engine, (registry) => [level("meadow"), level("cave")].forEach((one) => registry.register(one)), "meadow");
      await session.handle.advance(2, DT);
      const moving = engine.run(() => useScenes()).replace("cave");
      const seen: string[] = [];
      const picture = async () => {
        await session.handle.advance(1, DT);
        await settle();
        seen.push(world(session));
      };
      for (let i = 0; i < 3; i += 1) await picture();
      free();
      await moving;
      seen.push(world(session));
      await picture();
      expect(seen).toEqual(["meadow", "meadow", "meadow", "meadow", "cave"]);
    },
  );

  it("the camera and the world change on the same picture", async () => {
    const { session, nav } = await levels();
    const view = () => `${world(session)} ${inner(session.container, "world").style.transform}`;
    const seen = [view()];
    await nav.replace("cave");
    await settle();
    seen.push(view());
    await session.handle.advance(1, DT);
    seen.push(view());
    const [old, cave] = [`${MEADOW} translate(300px, 300px) scale(1)`, `${CAVE} translate(-100px, 300px) scale(1)`];
    expect(seen).toEqual([old, old, cave]);
  });

  it("at 144 pictures a second, with a camera of camera-core: the camera and the world change on the same picture", async () => {
    const session = await openSession({}, true, 60, { scenes: true });
    const { engine } = session.handle;
    await engine.use(CameraCorePlugin());
    const Eye = defineActor("Eye", OrthographicCameraPrefab, ({ x }: { x: number }) => {
      useCamera({ projection: "orthographic", viewport: "main" }).setPosition(x, 0);
    });
    const level = (name: string, x: number) =>
      defineScene(name, () => {
        const eyes = useActor(Eye);
        const wall = useHTML("world", "wall");
        wall.mount(name);
        wall.syncWorldPosition(x, 0);
        onEnter(() => void eyes.spawn({ x }));
      });
    // The second pair is less than a quarter of the view away: a camera that moves is blended there.
    const scenes = [level("meadow", 100), level("cave", 500), level("pond", 550)];
    await startScenes(engine, (registry) => scenes.forEach((one) => registry.register(one)), "meadow");
    await session.handle.advance(12, 1 / 144);
    const nav = engine.run(() => useScenes());
    const view = () => `${world(session)} ${inner(session.container, "world").style.transform.split(" ")[0]}`;
    const looks: Readonly<Record<string, string>> = { meadow: "meadow translate(300px,", cave: "cave translate(-100px,", pond: "pond translate(-150px," };
    // 144 pictures have 60 steps: 13 by change see each time left to the next step.
    const [seen, wanted] = [[view()], [looks.meadow]];
    for (let change = 0; change < 12; change += 1) {
      const to = change % 2 === 0 ? "cave" : change % 4 === 1 ? "pond" : "meadow";
      await nav.replace(to);
      for (let picture = 0; picture < 13; picture += 1) {
        await session.handle.advance(1, 1 / 144);
        await settle();
        seen.push(view());
      }
      wanted.push(looks[to]);
    }
    expect(seen.filter((one, i) => one !== seen[i - 1])).toEqual(wanted);
  });

  it("the slots that wait for the next picture take no click, and leave the page with it", async () => {
    const { session, nav } = await levels();
    const old = slots(session);
    let clicks = 0;
    const buttons = old.map((slot) => slot.appendChild(document.createElement("button")));
    for (const button of buttons) button.addEventListener("click", () => (clicks += 1));
    const click = () => buttons.forEach((button) => button.click());
    click();
    expect(clicks).toBe(2);
    await nav.replace("empty");
    click();
    expect([clicks, ...old.map((slot) => slot.isConnected)]).toEqual([2, true, true]);
    await session.handle.advance(1, DT);
    expect(slots(session)).toEqual([]);
    expect(old.map((slot) => slot.childNodes.length)).toEqual([0, 0]);
  });
});

describe("the content of a framework", () => {
  /** Two levels whose factory mounts the content and whose `onEnter` places it, under one key. */
  async function shared(clean: (text: string) => void) {
    const session = await openSession(
      {
        renderFn: (content, container) => {
          const text = String(Reflect.get(Object(content), "text"));
          container.appendChild(document.createElement("canvas")).textContent = text;
          return () => clean(text);
        },
      },
      true,
      60,
      { scenes: true },
    );
    const { engine } = session.handle;
    const level = (name: string) =>
      defineScene(name, () => {
        for (const key of ["wall", "hero"]) useHTML("world", key).mount(drawn(`${name}:${key}`));
        onEnter(() => {
          for (const key of ["wall", "hero"]) useHTML("world", key).syncWorldPosition(3, 3);
        });
      });
    await startScenes(engine, (registry) => [level("meadow"), level("cave")].forEach((one) => registry.register(one)), "meadow");
    await session.handle.advance(2, DT);
    return { session, engine, nav: engine.run(() => useScenes()) };
  }

  it("stays itself, not a copy, then is cleaned once, before any update of the next picture", async () => {
    const cleaned: string[] = [];
    const { session, engine, nav } = await shared((text) => cleaned.push(text));
    const old = [...session.container.querySelectorAll("canvas")];
    await nav.replace("cave");
    expect([world(session), old.every((one) => one.isConnected), cleaned]).toEqual([MEADOW, true, []]);
    const seen: string[][] = [];
    engine.hooks.hook("engine:before-update", () => void seen.push([...cleaned]));
    await session.handle.advance(2, DT);
    expect(world(session)).toBe(CAVE);
    expect([seen[0]?.sort(), cleaned.length]).toEqual([["meadow:hero", "meadow:wall"], 2]);
  });

  it("is cleaned when the engine stops just after the change", async () => {
    const cleaned: string[] = [];
    const { session, engine, nav } = await shared((text) => cleaned.push(text));
    await nav.replace("cave");
    await engine.stop();
    expect(cleaned.sort()).toEqual(["cave:hero", "cave:wall", "meadow:hero", "meadow:wall"]);
    expect(slots(session)).toEqual([]);
  });

  it("whose cleanup throws is told on the error bus, and every old slot goes", async () => {
    const { session, engine, nav } = await shared((text) => {
      if (text === "meadow:wall") throw new Error("no wall");
    });
    const told: string[] = [];
    engine.errors.on((event) => void told.push(`${event.code} ${event.message}`));
    await nav.replace("cave");
    await session.handle.advance(1, DT);
    expect(world(session)).toBe(CAVE);
    expect(slots(session).length).toBe(2);
    expect(told).toEqual(['RENDERER_HTML:CONTENT_CLEANUP_FAILED The cleanup of a content of the layer "world" threw.']);
  });
});

describe("a content of the HUD whose cleanup throws", () => {
  it("is told on the error bus, and its slot goes with its scene", async () => {
    const renderFn = (content: unknown, container: HTMLElement) => {
      container.textContent = String(Reflect.get(Object(content), "text"));
      return () => {
        throw new Error("no cleanup");
      };
    };
    const session = await openSession({ renderFn }, true, 60, { scenes: true });
    const { engine } = session.handle;
    const level = defineScene("level", () => useHTML("hud", "score").mount(drawn("10 points")));
    await startScenes(engine, (registry) => [level, defineScene("empty", () => {})].forEach((one) => registry.register(one)), "level");
    await session.handle.advance(1, DT);
    const score = () => session.container.querySelector("[data-gwen-slot]")?.textContent;
    expect(score()).toBe("10 points");
    const told: string[] = [];
    engine.errors.on((event) => void told.push(`${event.code} ${event.message}`));
    await engine.run(() => useScenes()).replace("empty");
    expect([score(), told]).toEqual([undefined, ["CORE:PLUGIN_RUNTIME_ERROR no cleanup"]]);
  });
});

describe("a viewport region set by the next scene waits for its first picture", () => {
  const half = ({ handle }: Session): void => {
    handle.engine.inject("viewportManager").set("main", { ...FULL, width: 0.5 });
  };
  const width = ({ container }: Session) => container.querySelector<HTMLElement>('[data-gwen-layer="renderer:html:world"]')?.style.width;
  const places = ["onEnter", "scene:enter", "the code after replace()"] as const;
  it.each(places.flatMap((place) => (["meadow", "empty"] as const).map((before) => [place, before] as const)))("in %s, after %s", async (place, before) => {
    const { session, engine, nav } = await levels({}, place === "onEnter" ? half : undefined);
    if (before === "empty") await nav.replace(before);
    await session.handle.advance(1, DT);
    if (place === "scene:enter") engine.hooks.hook("scene:enter", () => half(session));
    await nav.replace("cave");
    if (place === "the code after replace()") half(session);
    expect([world(session), width(session)]).toEqual([before === "empty" ? "" : MEADOW, "800px"]);
    await session.handle.advance(1, DT);
    expect([world(session), width(session)]).toEqual([CAVE, "400px"]);
  });

  it("when that scene draws nothing: the old level is not moved", async () => {
    const { session, nav } = await levels();
    await nav.replace("empty");
    half(session);
    expect([world(session), width(session)]).toEqual([MEADOW, "800px"]);
    await session.handle.advance(1, DT);
    expect([world(session), width(session)]).toEqual(["", "400px"]);
  });
});

describe("no old slot stays behind", () => {
  it("when it waits for the pose of a new actor: it is not shown at a wrong place", async () => {
    const { session, nav, heroes } = await levels();
    heroes[0]?.follow(spawnAt(session, 9));
    expect(world(session)).toBe("meadow:wall");
    await nav.replace("empty");
    expect([world(session), slots(session).length]).toEqual(["meadow:wall", 1]);
  });

  it("when the engine stops, also just after a change of scene", async () => {
    const { session, engine, nav } = await levels();
    await nav.replace("cave");
    await engine.stop();
    expect(session.container.querySelectorAll("[data-gwen-slot]").length).toBe(0);
  });

  it("when the viewport goes away just after a change of scene, and comes back", async () => {
    const { session, engine, nav } = await levels();
    const viewports = engine.inject("viewportManager");
    await nav.replace("empty");
    viewports.remove("main");
    expect(slots(session)).toEqual([]);
    viewports.set("main", FULL);
    await session.handle.advance(2, DT);
    expect(slots(session)).toEqual([]);
  });

  it("when a keepAlive scene goes to sleep: no part of it is shown alone", async () => {
    const session = await openSession({}, true, 60, { scenes: true });
    const { engine } = session.handle;
    const put = (key: string) => {
      const slot = useHTML("world", key);
      slot.mount(`town:${key}`);
      slot.syncWorldPosition(1, 1);
    };
    const town = defineScene("town", () => (put("wall"), onEnter(() => put("hero"))), { keepAlive: true });
    await startScenes(engine, (registry) => [town, defineScene("empty", () => {})].forEach((one) => registry.register(one)), "town");
    await session.handle.advance(2, DT);
    expect(world(session)).toBe("town:wall town:hero");
    await engine.run(() => useScenes()).push("empty");
    expect(world(session)).toBe("town:wall town:hero");
    await session.handle.advance(1, DT);
    expect(slots(session).map((slot) => [slot.textContent, slot.hasAttribute("hidden")])).toEqual([["town:wall", true]]);
  });

  it("in a layer that no picture ever placed", async () => {
    const { session, engine } = await levels({ layers: { world: { order: 1, coordinate: "world", viewportId: "other" } } });
    expect([slots(session).length, world(session)]).toEqual([2, ""]);
    await engine.run(() => useScenes()).replace("empty");
    expect(slots(session)).toEqual([]);
  });
});

describe("what the game removes while its scene plays", () => {
  it("unmount() between two pictures removes the slot at once", async () => {
    const { session, heroes } = await levels();
    heroes[0]?.unmount();
    expect(slots(session).map((slot) => slot.textContent)).toEqual(["meadow:wall"]);
  });

  const phases = ["engine:update", "engine:render"] as const;
  const cases = ["unmount", "despawn", "despawn after a refused navigation"].flatMap((how) => phases.map((phase) => [how, phase] as const));
  it.each([...cases, ["despawn after a refused navigation, with no step,", "engine:render"] as const])("%s in %s: it is gone on the same picture", async (how, phase) => {
    const { session, engine, nav } = await levels();
    const refuse = async (): Promise<void> => {
      const open = engine.hooks.hook("scene:beforeLeave", () => {
        open();
        throw new Error("not now");
      });
      await expect(nav.replace("cave")).rejects.toThrow("not now");
    };
    if (how.endsWith("navigation")) {
      // The game holds too: the end of the hold of the navigation is what counts.
      engine.time.holdSimulation("game");
      await refuse();
    }
    const ends: (() => void)[] = [];
    const Coin = defineActor(() => {
      const coin = useHTML("world", "coin");
      coin.mount("coin");
      coin.syncWorldPosition(1, 1);
      ends.push(() => coin.unmount());
    });
    await engine.use(Coin.plugin);
    const [coins] = engine.run(() => withCleanup(() => useActor(Coin)));
    const id = coins.spawn();
    await session.handle.advance(2, DT);
    expect(world(session)).toBe(`${MEADOW} coin`);
    const noStep = how.includes("no step");
    if (noStep) await refuse();
    const stop = engine.hooks.hook(phase, () => {
      stop();
      if (how === "unmount") ends.forEach((end) => end());
      else coins.despawn(id);
    });
    await session.handle.advance(1, noStep ? DT / 100 : DT);
    expect(world(session)).toBe(MEADOW);
    expect(slots(session).length).toBe(2);
  });

  it("despawn between two pictures, in a scene that made nothing itself: the slot is gone at once", async () => {
    const session = await openSession({}, true, 60, { scenes: true });
    const { engine } = session.handle;
    const Coin = defineActor(() => {
      const coin = useHTML("world", "coin");
      coin.mount("coin");
      coin.syncWorldPosition(1, 1);
    });
    await engine.use(Coin.plugin);
    const [coins] = engine.run(() => withCleanup(() => useActor(Coin)));
    let take = (): void => {};
    const bare = defineScene("bare", () => {
      onEnter(() => {
        const id = coins.spawn();
        take = () => coins.despawn(id);
      });
    });
    await startScenes(engine, (registry) => registry.register(bare), "bare");
    await session.handle.advance(2, DT);
    expect(world(session)).toBe("coin");
    take();
    expect(slots(session)).toEqual([]);
  });

  it("despawn in a render while the next scene still enters: it is gone on the same picture", async () => {
    const Coin = defineActor(() => {
      const coin = useHTML("world", "coin");
      coin.mount("coin");
      coin.syncWorldPosition(1, 1);
    });
    let enter = (): void => {};
    const { session, engine, nav } = await levels({}, () => new Promise((done) => (enter = done)));
    await engine.use(Coin.plugin);
    const [coins] = engine.run(() => withCleanup(() => useActor(Coin)));
    const moving = nav.replace("cave");
    await settle();
    const id = coins.spawn();
    await session.handle.advance(2, DT);
    expect(world(session)).toContain("coin");
    const stop = engine.hooks.hook("engine:render", () => {
      stop();
      coins.despawn(id);
    });
    await session.handle.advance(1, DT);
    expect(world(session)).not.toContain("coin");
    enter();
    await moving;
  });
});
