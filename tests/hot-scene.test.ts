// A save of the file of a scene, while the game runs (#74): the slots of the old code go, the ones of the new code stay.
// Real engine, real scenes, real swap of gwen, real render host, real plugin (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { defineActor, onStart, useActor, useEntityId } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { hotReplaceScene, startScenes } from "@gwenjs/core/testing";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { closeSessions, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const DT = 1 / 60;
type Scene = ReturnType<typeof defineScene>;

/** The text of every slot of the page, in any layer, shown or not. */
const slots = ({ container }: Session): string[] =>
  [...container.querySelectorAll<HTMLElement>("[data-gwen-slot]")].map((slot) => slot.textContent ?? "").sort();
/** The same, of the slots that the browser paints. */
const shown = ({ container }: Session): string[] =>
  [...container.querySelectorAll<HTMLElement>("[data-gwen-slot]")]
    .filter((slot) => slot.style.visibility !== "hidden" && !slot.hasAttribute("hidden"))
    .map((slot) => slot.textContent ?? "")
    .sort();

/** A hero with an element that follows it. */
const Hero = defineActor("Hero", ({ content }: { content: unknown }) => {
  const id = useEntityId();
  const html = useHTML("world", `hero:${id}`);
  onStart(() => {
    html.mount(content);
    html.follow(id);
  });
});

interface SaveOptions {
  readonly keepAlive?: boolean;
  readonly overlay?: "modal";
  /** The content is an object that `renderFn` draws, not html. */
  readonly framework?: boolean;
}
/**
 * The code of the scene `name` at one save. The factory draws `parts` in the world and a score in the
 * HUD, `onEnter` draws a door and spawns a hero.
 */
const save = (name: string, version: string, parts: readonly string[], { framework = false, ...options }: SaveOptions = {}): Scene =>
  defineScene(
    name,
    () => {
      const content = (part: string): unknown => (framework ? { text: `${version}:${part}` } : `${version}:${part}`);
      const put = (part: string): void => {
        const slot = useHTML("world", part);
        slot.mount(content(part));
        slot.syncWorldPosition(1, 1);
      };
      parts.forEach(put);
      useHTML("hud", "score").mount(content("score"));
      const heroes = useActor(Hero);
      onEnter(() => {
        put("door");
        heroes.spawn({ content: content("hero") }, { at: [5, 5] });
      });
    },
    options,
  );
/** What is in the page when the code `version` plays with `parts`, and nothing else is there. */
const only = (version: string, ...parts: string[]): string[] =>
  [...parts, "door", "hero", "score"].map((part) => `${version}:${part}`).sort();

async function game(scenes: readonly Scene[], first: string, options: Partial<HTMLRendererPluginOptions> = {}) {
  const session = await openSession(options, true, 60, { scenes: true });
  const { engine } = session.handle;
  await engine.use(Hero.plugin);
  await startScenes(engine, (registry) => scenes.forEach((one) => registry.register(one)), first);
  await session.handle.advance(3, DT);
  return { session, nav: engine.run(() => useScenes()), picture: () => session.handle.advance(1, DT) };
}
const applied = (name: string) => ({ status: "applied", kind: "scene", name, count: 1 });

describe("a hot reload of a scene leaves no old slot behind", () => {
  it("in the scene that plays, save after save", async () => {
    const saves = [
      save("meadow", "one", ["wall", "coin"]),
      save("meadow", "two", ["wall", "torch"]),
      save("meadow", "three", []),
      save("meadow", "four", ["wall", "coin"]),
    ] as const;
    const { session, picture } = await game([saves[0]], "meadow");
    const seen = [shown(session)];
    let last: Scene = saves[0];
    for (const next of saves.slice(1)) {
      expect(await hotReplaceScene(last, next)).toEqual(applied("meadow"));
      last = next;
      seen.push(slots(session));
      await picture();
      seen.push(shown(session), slots(session));
    }
    const [two, three, four] = [only("two", "wall", "torch"), only("three"), only("four", "wall", "coin")];
    expect(seen).toEqual([only("one", "wall", "coin"), two, two, two, three, three, three, four, four, four]);
  });

  it("with the content of a framework: each old content is cleaned once, before the new content of its key", async () => {
    const told: string[] = [];
    const renderFn = (content: unknown, container: HTMLElement) => {
      const text = String(Reflect.get(Object(content), "text"));
      container.textContent = text;
      told.push(`+${text}`);
      return () => void told.push(`-${text}`);
    };
    const [one, two] = [save("meadow", "one", ["wall", "coin"], { framework: true }), save("meadow", "two", ["wall"], { framework: true })];
    const { session, picture } = await game([one], "meadow", { renderFn });
    told.length = 0;
    await hotReplaceScene(one, two);
    await picture();
    await picture();
    expect(slots(session)).toEqual(only("two", "wall"));
    expect([...told].sort()).toEqual([...only("two", "wall").map((part) => `+${part}`), ...only("one", "wall", "coin").map((part) => `-${part}`)].sort());
    for (const part of ["wall", "door", "score", "hero"]) expect(told.indexOf(`-one:${part}`), part).toBeLessThan(told.indexOf(`+two:${part}`));
  });

  it("just after a change of scene, when the slots of the level before wait for the next picture", async () => {
    const [meadow, cave, next] = [save("meadow", "meadow", ["wall"]), save("cave", "one", ["wall", "coin"]), save("cave", "two", ["wall"])];
    const { session, nav, picture } = await game([meadow, cave], "meadow");
    await nav.replace("cave");
    // The score is not in a world layer: it changed at once.
    const waiting = only("meadow", "wall").filter((text) => text !== "meadow:score");
    expect([shown(session), slots(session)]).toEqual([[...waiting, "one:score"].sort(), [...waiting, ...only("one", "wall", "coin")].sort()]);
    expect(await hotReplaceScene(cave, next)).toEqual(applied("cave"));
    // The cave of the old code was never shown: it goes at once. The meadow waits.
    expect(slots(session)).toEqual([...waiting, ...only("two", "wall")].sort());
    await picture();
    expect([shown(session), slots(session)]).toEqual([only("two", "wall"), only("two", "wall")]);
  });

  it("in a scene under an overlay, then in the overlay, which closes after", async () => {
    const [level, level2] = [save("level", "level", ["wall", "coin"]), save("level", "level2", ["wall"])];
    const [menu, menu2] = [save("menu", "menu", ["title", "help"], { overlay: "modal" }), save("menu", "menu2", ["title"], { overlay: "modal" })];
    const { session, nav, picture } = await game([level, menu], "level");
    await nav.push("menu");
    await picture();
    const seen = [shown(session)];
    for (const [old, next] of [[level, level2], [menu, menu2]] as const) {
      expect(await hotReplaceScene(old, next)).toEqual(applied(next.sceneName));
      seen.push(slots(session));
      await picture();
      seen.push(shown(session), slots(session));
    }
    await nav.back();
    await picture();
    seen.push(shown(session), slots(session));
    const both = (...pages: string[][]) => pages.flat().sort();
    const [under, over] = [only("level2", "wall"), only("menu2", "title")];
    expect(seen).toEqual([
      both(only("level", "wall", "coin"), only("menu", "title", "help")),
      ...Array.from({ length: 3 }, () => both(under, only("menu", "title", "help"))),
      ...Array.from({ length: 3 }, () => both(under, over)),
      under,
      under,
    ]);
  });

  it("in a keepAlive scene that sleeps: its hidden slots go, and it comes back with the new code", async () => {
    const [town, town2] = [save("town", "one", ["wall", "coin"], { keepAlive: true }), save("town", "two", ["wall"], { keepAlive: true })];
    const { session, nav, picture } = await game([town, save("inn", "inn", [])], "town");
    await nav.push("inn");
    await picture();
    // The door is of `onEnter`, which ended. The rest sleeps.
    expect([shown(session), slots(session)]).toEqual([only("inn"), [...only("inn"), "one:coin", "one:hero", "one:score", "one:wall"].sort()]);
    expect(await hotReplaceScene(town, town2)).toEqual(applied("town"));
    expect(slots(session)).toEqual(only("inn"));
    await nav.back();
    await picture();
    expect([shown(session), slots(session)]).toEqual([only("two", "wall"), only("two", "wall")]);
  });

  it("with a content whose cleanup throws: its slot goes all the same, and the old code draws nothing any more", async () => {
    const renderFn = (content: unknown, container: HTMLElement) => {
      const text = String(Reflect.get(Object(content), "text"));
      container.textContent = text;
      return () => {
        if (text === "one:wall" || text === "one:score") throw new Error(`no cleanup of ${text}`);
      };
    };
    const old: HTMLRendererHandle[] = [];
    const code = (version: string): Scene =>
      defineScene("meadow", () => {
        for (const [layer, key] of [["world", "wall"], ["hud", "score"]] as const) {
          const slot = useHTML(layer, key);
          slot.mount({ text: `${version}:${key}` });
          if (layer === "world") slot.syncWorldPosition(1, 1);
          if (version === "one") old.push(slot);
        }
      });
    const [one, two] = [code("one"), code("two")];
    const { session, picture } = await game([one], "meadow", { renderFn });
    const told: string[] = [];
    session.handle.engine.errors.on((event) => void told.push(`${event.code} ${event.message}`));
    expect(await hotReplaceScene(one, two)).toEqual(applied("meadow"));
    expect(slots(session)).toEqual(["two:score", "two:wall"]);
    for (const slot of old) slot.mount({ text: "late" });
    await picture();
    expect([shown(session), slots(session)]).toEqual([["two:score", "two:wall"], ["two:score", "two:wall"]]);
    // The cleanups of a scope run from the last one. gwen tells the first error, and logs the next ones.
    expect(told).toEqual(["CORE:PLUGIN_RUNTIME_ERROR no cleanup of one:score"]);
  });

  it("with an actor of the same file, which each save defines again", async () => {
    const file = (version: string): Scene => {
      const Coin = defineActor("Coin", () => {
        const coin = useHTML("world", "coin");
        coin.mount(`${version}:coin`);
        coin.syncWorldPosition(1, 1);
      });
      return defineScene("meadow", () => {
        const coins = useActor(Coin);
        onEnter(() => void coins.spawn());
      });
    };
    const [one, two] = [file("one"), file("two")];
    const { session, picture } = await game([one], "meadow");
    const seen = [shown(session)];
    expect(await hotReplaceScene(one, two)).toEqual(applied("meadow"));
    seen.push(slots(session));
    await picture();
    expect([...seen, shown(session), slots(session)]).toEqual([["one:coin"], ["two:coin"], ["two:coin"], ["two:coin"]]);
  });

  it.each([
    ["factory", "[meadow] setup threw: a typing error"],
    ["onEnter", "a typing error"],
  ])("when the %s of the new code throws after it drew: the page is empty, then the next good save is alone in it", async (where, message) => {
    const [one, two] = [save("meadow", "one", ["wall", "coin"]), save("meadow", "two", ["wall"])];
    const broken = defineScene("meadow", () => {
      const fail = (): void => {
        useHTML("world", "wall").mount("broken:wall");
        useHTML("hud", "score").mount("broken:score");
        throw new Error("a typing error");
      };
      if (where === "factory") fail();
      else onEnter(fail);
    });
    const { session, picture } = await game([one], "meadow");
    const told: string[] = [];
    session.handle.engine.errors.on((event) => void told.push(`${event.code} ${event.message}`));
    // gwen#2167 adds `failed: 1` here. Make it exact again once the stack has it.
    expect(await hotReplaceScene(one, broken)).toMatchObject({ ...applied("meadow"), count: 0 });
    const seen = [slots(session)];
    await picture();
    seen.push(slots(session));
    expect(await hotReplaceScene(broken, two)).toEqual(applied("meadow"));
    await picture();
    expect([...seen, shown(session), slots(session)]).toEqual([[], [], only("two", "wall"), only("two", "wall")]);
    expect(told).toEqual([`CORE:PLUGIN_RUNTIME_ERROR ${message}`]);
  });
});
