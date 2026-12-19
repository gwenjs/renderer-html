/** Game UI under a modal overlay is inert (#37). Real engine, real WASM, real plugin, real scene runtime. */

import { afterEach, describe, expect, it } from "vitest";
import { defineActor, definePrefab, useActor } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import type { GwenSceneNavigator, SceneOverlayKind } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

/** A button that counts the click, pointerdown and keydown events it receives. */
function counter(): { el: HTMLButtonElement; hits: () => number; poke: () => void } {
  let hits = 0;
  const el = document.createElement("button");
  for (const type of ["click", "pointerdown", "keydown"])
    el.addEventListener(type, () => (hits += 1));
  const poke = (): void => {
    el.click();
    el.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
    el.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  };
  return { el, hits: () => hits, poke };
}
type Counter = ReturnType<typeof counter>;

/** What a player gets from the button: its slot attributes and the events that reached it on one poke. */
function probe(button: Counter): { inert: boolean; ariaHidden: string | null; events: number } {
  const slot = button.el.closest("[data-gwen-slot]");
  const before = button.hits();
  button.poke();
  return {
    inert: slot?.hasAttribute("inert") ?? false,
    ariaHidden: slot?.getAttribute("aria-hidden") ?? null,
    events: button.hits() - before,
  };
}
const LIVE = { inert: false, ariaHidden: null, events: 3 };
const BLOCKED = { inert: true, ariaHidden: "true", events: 0 };

/** A Level with a scene slot and an actor slot, and overlays that each mount one button on `menu`. */
async function level(overlays: Array<[string, SceneOverlayKind | "throws"]>) {
  const session = await openSession(
    { layers: { hud: { order: 100 }, menu: { order: 200 } } },
    true,
    undefined,
    {
      scenes: true,
    },
  );
  await session.handle.advance(1, 1 / 60);
  const shop = counter();
  const actorButton = counter();
  const menus = new Map<string, Counter>();
  const box: { hud?: HTMLRendererHandle } = {};
  const Hud = defineActor(definePrefab([]), () => {
    useHTML("hud", "actor-hud").mount(actorButton.el);
    return {};
  });
  const Level = defineScene("Level", () => {
    const hud = useHTML("hud", "shop");
    box.hud = hud;
    const actors = useActor(Hud);
    onEnter(() => {
      hud.mount(shop.el);
      actors.spawn();
    });
  });
  const scenes = overlays.map(([name, kind]) => {
    const menu = counter();
    menus.set(name, menu);
    return defineScene(
      name,
      () => {
        if (kind === "throws") throw new Error(`${name} cannot open`);
        const ui = useHTML("menu", name);
        onEnter(() => ui.mount(menu.el));
      },
      { overlay: kind === "throws" ? "modal" : kind },
    );
  });
  await startScenes(
    session.handle.engine,
    (registry) => {
      registry.register(Level);
      for (const scene of scenes) registry.register(scene);
    },
    "Level",
  );
  const nav: GwenSceneNavigator = session.handle.engine.run(() => useScenes());
  const menu = (name: string): Counter => {
    const found = menus.get(name);
    if (found === undefined) throw new Error(`no overlay ${name}`);
    return found;
  };
  const hud = (): HTMLRendererHandle => {
    if (box.hud === undefined) throw new Error("Level did not run");
    return box.hud;
  };
  return { session, nav, shop, actorButton, menu, hud };
}

describe("a modal overlay over the Level", () => {
  it("makes the scene and actor slots inert and aria-hidden and stops their events; its own slot stays live", async () => {
    const { nav, shop, actorButton, menu } = await level([["Pause", "modal"]]);
    const before = { shop: probe(shop), actor: probe(actorButton) };
    await nav.push("Pause");
    const under = { shop: probe(shop), actor: probe(actorButton), pause: probe(menu("Pause")) };
    expect({ before, under }).toEqual({
      before: { shop: LIVE, actor: LIVE },
      under: { shop: BLOCKED, actor: BLOCKED, pause: LIVE },
    });
  });

  it("back() removes every attribute and the capture listener, on a second open and close too", async () => {
    const { nav, shop, actorButton } = await level([["Pause", "modal"]]);
    const cycles: unknown[] = [];
    for (let cycle = 0; cycle < 2; cycle += 1) {
      await nav.push("Pause");
      const under = probe(shop);
      await nav.back();
      cycles.push({ under, after: probe(shop), actor: probe(actorButton) });
    }
    const cycle = { under: BLOCKED, after: LIVE, actor: LIVE };
    expect(cycles).toEqual([cycle, cycle]);
  });

  it("a slot created while the Level is covered is inert at once, and live after back()", async () => {
    const { nav, hud } = await level([["Pause", "modal"]]);
    await nav.push("Pause");
    // unmount() releases the slot: the next mount() creates a new one under the modal.
    hud().unmount();
    const late = counter();
    hud().mount(late.el);
    const under = probe(late);
    await nav.back();
    expect({ under, after: probe(late) }).toEqual({ under: BLOCKED, after: LIVE });
  });

  // Blocked by the core: `pushOverlay` (gwen packages/core/src/scene/runtime/scene-navigator.ts) runs
  // `enterScene` (the modal's onEnter) before `syncOverlays` covers the Level. Measured: [false].
  it.skip("the Level's slot is already inert when the modal's onEnter runs", async () => {
    const session = await openSession({ layers: { hud: { order: 100 } } }, true, undefined, {
      scenes: true,
    });
    await session.handle.advance(1, 1 / 60);
    const shop = counter();
    const seen: Array<boolean | undefined> = [];
    const Level = defineScene("Level", () => {
      const hud = useHTML("hud", "shop");
      onEnter(() => hud.mount(shop.el));
    });
    const Pause = defineScene(
      "Pause",
      () =>
        onEnter(() => {
          seen.push(shop.el.closest("[data-gwen-slot]")?.hasAttribute("inert"));
        }),
      {
        overlay: "modal",
      },
    );
    await startScenes(
      session.handle.engine,
      (registry) => {
        registry.register(Level);
        registry.register(Pause);
      },
      "Level",
    );
    await session.handle.engine.run(() => useScenes()).push("Pause");
    expect(seen).toEqual([true]);
  });
});

describe("other overlays", () => {
  it("passthrough: no slot is inert and the game button gets its events", async () => {
    const { nav, shop, actorButton, menu } = await level([["Map", "passthrough"]]);
    await nav.push("Map");
    expect({ shop: probe(shop), actor: probe(actorButton), map: probe(menu("Map")) }).toEqual({
      shop: LIVE,
      actor: LIVE,
      map: LIVE,
    });
  });

  it("modal over modal: the first modal is inert under the second; closing the second restores the first only", async () => {
    const { nav, shop, menu } = await level([
      ["Pause", "modal"],
      ["Confirm", "modal"],
    ]);
    await nav.push("Pause");
    await nav.push("Confirm");
    const two = { shop: probe(shop), pause: probe(menu("Pause")), confirm: probe(menu("Confirm")) };
    await nav.back();
    const one = { shop: probe(shop), pause: probe(menu("Pause")) };
    await nav.back();
    expect({ two, one, none: probe(shop) }).toEqual({
      two: { shop: BLOCKED, pause: BLOCKED, confirm: LIVE },
      one: { shop: BLOCKED, pause: LIVE },
      none: LIVE,
    });
  });

  it("8 modals: each one is blocked while covered and live again only when it is on top", async () => {
    const names = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8"];
    const { nav, shop, menu } = await level(
      names.map((name): [string, SceneOverlayKind] => [name, "modal"]),
    );
    for (const name of names) await nav.push(name);
    // One letter per button, Level first: x blocked, o live, - closed.
    const states = (): string =>
      [shop, ...names.map(menu)]
        .map((button) => (button.el.isConnected ? (probe(button).inert ? "x" : "o") : "-"))
        .join("");
    const seen = [states()];
    for (let open = names.length; open > 0; open -= 1) {
      await nav.back();
      seen.push(states());
    }
    expect(seen).toEqual([
      "xxxxxxxxo",
      "xxxxxxxo-",
      "xxxxxxo--",
      "xxxxxo---",
      "xxxxo----",
      "xxxo-----",
      "xxo------",
      "xo-------",
      "o--------",
    ]);
  });

  it("a modal whose factory throws: the push fails, no game slot stays inert, the next modal still blocks", async () => {
    const { nav, shop, actorButton } = await level([
      ["Broken", "throws"],
      ["Pause", "modal"],
    ]);
    const failed = await nav.push("Broken").then(
      (result) => (result.ok ? "opened" : result.reason),
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    const after = { stack: [...nav.stack], shop: probe(shop), actor: probe(actorButton) };
    await nav.push("Pause");
    expect({ failed, after, pause: probe(shop) }).toEqual({
      failed: "Broken cannot open",
      after: { stack: ["Level"], shop: LIVE, actor: LIVE },
      pause: BLOCKED,
    });
  });
});
