/** `freezeCoveredUi` (#39): the layer roots under a freezing modal. Real engine, real WASM, real scene runtime. */

import { afterEach, describe, expect, it } from "vitest";
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import type { GwenSceneNavigator, GwenSceneOptions } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { closeSessions, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const FROZEN = "gwen-html-frozen";

/** The root of layer `name`. */
function root(session: Session, name: string): HTMLElement {
  const found = session.container.querySelector(`[data-gwen-layer="renderer:html:${name}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`no layer ${name}`);
  return found;
}

/**
 * A Level that draws on `hud`, and one modal per entry that draws on its own layer (its name in
 * lower case) and onEnter throws when `throws` is set.
 */
async function game(
  overlays: Array<[string, GwenSceneOptions, "throws"?]>,
  plugin: Partial<HTMLRendererPluginOptions> = {},
) {
  const layers: HTMLRendererPluginOptions["layers"] = { hud: { order: 100 } };
  for (const [index, [name]] of overlays.entries())
    layers[name.toLowerCase()] = { order: 200 + index };
  const session = await openSession({ layers, ...plugin }, true, undefined, { scenes: true });
  await session.handle.advance(1, 1 / 60);
  const Level = defineScene("Level", () => {
    const hud = useHTML("hud", "badge");
    onEnter(() => hud.mount("<span>HP 3</span>"));
  });
  const scenes = overlays.map(([name, options, throws]) =>
    defineScene(
      name,
      () => {
        const ui = useHTML(name.toLowerCase(), name);
        onEnter(() => {
          if (throws === "throws") throw new Error(`${name} cannot open`);
          ui.mount(`<b>${name}</b>`);
        });
      },
      { overlay: "modal", ...options },
    ),
  );
  await startScenes(
    session.handle.engine,
    (registry) => {
      registry.register(Level);
      for (const scene of scenes) registry.register(scene);
    },
    "Level",
  );
  const nav: GwenSceneNavigator = session.handle.engine.run(() => useScenes());
  /** One letter per layer, `hud` first: x frozen, o not. */
  const frozen = (): string =>
    ["hud", ...overlays.map(([name]) => name.toLowerCase())]
      .map((name) => (root(session, name).classList.contains(FROZEN) ? "x" : "o"))
      .join("");
  return { session, nav, frozen };
}

/** A Web Animation on the root of `hud`, started before any modal opens. */
function spin(session: Session): Animation {
  return root(session, "hud").animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 1000,
    iterations: Infinity,
  });
}

describe("freezeCoveredUi on a modal", () => {
  it("freezes the layer of the covered Level, not the modal's own layer, and back() unfreezes it", async () => {
    const { nav, frozen } = await game([["Pause", { freezeCoveredUi: true }]]);
    const before = frozen();
    await nav.push("Pause");
    const under = frozen();
    await nav.back();
    expect({ before, under, after: frozen() }).toEqual({ before: "oo", under: "xo", after: "oo" });
  });

  it("two modals asking: the game UI stays frozen until the last one closes", async () => {
    const { nav, frozen } = await game([
      ["Pause", { freezeCoveredUi: true }],
      ["Confirm", { freezeCoveredUi: true }],
    ]);
    await nav.push("Pause");
    await nav.push("Confirm");
    const two = frozen();
    await nav.back();
    const one = frozen();
    await nav.back();
    expect([two, one, frozen()]).toEqual(["xxo", "xoo", "ooo"]);
  });

  it("8 modals, only the second asks: frozen under it, unfrozen at its close only", async () => {
    const names = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8"];
    const { nav, frozen } = await game(
      names.map((name): [string, GwenSceneOptions] => [
        name,
        name === "M2" ? { freezeCoveredUi: true } : {},
      ]),
    );
    for (const name of names) await nav.push(name);
    const seen = [frozen()];
    for (let open = names.length; open > 0; open -= 1) {
      await nav.back();
      seen.push(frozen());
    }
    expect(seen).toEqual([
      "xxooooooo",
      "xxooooooo",
      "xxooooooo",
      "xxooooooo",
      "xxooooooo",
      "xxooooooo",
      "xxooooooo",
      "ooooooooo",
      "ooooooooo",
    ]);
  });

  it("pauses a running Web Animation of a frozen root and plays it again on close", async () => {
    const { session, nav } = await game([["Pause", { freezeCoveredUi: true }]]);
    const animation = spin(session);
    await nav.push("Pause");
    const under = animation.playState;
    await nav.back();
    expect({ under, after: animation.playState }).toEqual({ under: "paused", after: "running" });
  });

  it("leaves paused an animation the game paused itself", async () => {
    const { session, nav } = await game([["Pause", { freezeCoveredUi: true }]]);
    const animation = spin(session);
    animation.pause();
    await nav.push("Pause");
    await nav.back();
    expect(animation.playState).toBe("paused");
  });
  it("two engines: a freeze in one leaves the layers of the other alone", async () => {
    const a = await game([["Pause", { freezeCoveredUi: true }]]);
    const b = await game([["Pause", { freezeCoveredUi: true }]]);
    await a.nav.push("Pause");
    expect({ a: a.frozen(), b: b.frozen() }).toEqual({ a: "xo", b: "oo" });
  });
  it("a layer whose last slot of the Level was released is not frozen", async () => {
    const layers = { hud: { order: 100 }, fx: { order: 150 }, pause: { order: 200 } };
    const session = await openSession({ layers }, true, undefined, { scenes: true });
    await session.handle.advance(1, 1 / 60);
    const Spark = defineActor(definePrefab([]), () => {
      useHTML("fx", "spark").mount("<i>*</i>");
      return {};
    });
    const box: { despawn?: () => void } = {};
    const Level = defineScene("Level", () => {
      useHTML("hud", "badge").mount("<span>HP 3</span>");
      const sparks = useActor(Spark);
      onEnter(() => {
        const id = sparks.spawn();
        box.despawn = () => sparks.despawn(id);
      });
    });
    const Pause = defineScene("Pause", () => undefined, {
      overlay: "modal",
      freezeCoveredUi: true,
    });
    await startScenes(
      session.handle.engine,
      (registry) => {
        registry.register(Level);
        registry.register(Pause);
      },
      "Level",
    );
    box.despawn?.();
    await session.handle.engine.run(() => useScenes()).push("Pause");
    const frozen = (name: string): boolean => root(session, name).classList.contains(FROZEN);
    expect({ hud: frozen("hud"), fx: frozen("fx") }).toEqual({ hud: true, fx: false });
  });
});

describe("failure and teardown", () => {
  it("unhappy: the freezing modal's onEnter throws; the push fails, no root keeps the class, the badge still runs, the next freezing modal freezes", async () => {
    const { session, nav, frozen } = await game([
      ["Broken", { freezeCoveredUi: true }, "throws"],
      ["Pause", { freezeCoveredUi: true }],
    ]);
    const animation = spin(session);
    const failed = await nav.push("Broken").then(
      (result) => (result.ok ? "opened" : result.reason),
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    const after = { stack: [...nav.stack], frozen: frozen(), play: animation.playState };
    await nav.push("Pause");
    expect({ failed, after, next: frozen() }).toEqual({
      failed: "Broken cannot open",
      after: { stack: ["Level"], frozen: "ooo", play: "running" },
      next: "xoo",
    });
  });

  it("engine.stop() under the modal removes the class and plays the paused animation", async () => {
    const { session, nav } = await game([["Pause", { freezeCoveredUi: true }]]);
    const animation = spin(session);
    // The renderer removes its layers on stop: keep the roots to read them after.
    const roots = [root(session, "hud"), root(session, "pause")];
    const read = () => ({
      frozen: roots.map((el) => (el.classList.contains(FROZEN) ? "x" : "o")).join(""),
      play: animation.playState,
    });
    await nav.push("Pause");
    const under = read();
    await session.handle.engine.stop();
    expect({ under, stopped: read() }).toEqual({
      under: { frozen: "xo", play: "paused" },
      stopped: { frozen: "oo", play: "running" },
    });
  });
});

describe("module default", () => {
  it("default true and no scene option: frozen; scene option false: not frozen", async () => {
    const { nav, frozen } = await game(
      [
        ["Pause", {}],
        ["Options", { freezeCoveredUi: false }],
      ],
      { freezeCoveredUi: true },
    );
    await nav.push("Pause");
    const byDefault = frozen();
    await nav.back();
    await nav.push("Options");
    expect({ byDefault, overridden: frozen() }).toEqual({ byDefault: "xoo", overridden: "ooo" });
  });

  it("a value that is not a boolean is a config issue", () => {
    const value: boolean = JSON.parse('"yes"');
    expect(HTMLRendererPlugin({ freezeCoveredUi: value }).validateOptions()).toEqual([
      {
        path: "freezeCoveredUi",
        expected: "a boolean",
        received: '"yes"',
        owner: "@gwenjs/renderer-html",
      },
    ]);
  });
});
