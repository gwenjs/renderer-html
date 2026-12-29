// A game with no `onPreload` is built with the flag `scenePreload` off: `scene:preload` tells nothing then (#74).
import { afterEach, expect, it, vi } from "vitest";
import { defineScene, onExit, onTransitionExit, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import { useHTML } from "../src/composables/use-html.js";
import { closeSessions, openSession } from "./support/host.js";

// Before the engine loads: it reads its build flags once.
vi.hoisted(() => void Object.assign(globalThis, { __GWEN_SCENE_PRELOAD__: false }));

let free = (): void => {};
afterEach(async () => {
  free();
  await closeSessions();
});

it.each([["onTransitionExit", onTransitionExit], ["onExit", onExit]] as const)(
  "with no preload, a navigation held by an async %s: the old level stays alone, then the two change",
  async (_, hook) => {
    const session = await openSession({}, true, 60, { scenes: true });
    const { engine } = session.handle;
    const told: string[] = [];
    engine.hooks.hook("scene:preload", ({ to }) => void told.push(to));
    const level = (name: string) =>
      defineScene(name, () => {
        const wall = useHTML("world", "wall");
        wall.mount(name);
        wall.syncWorldPosition(1, 1);
        if (name === "meadow") hook(() => new Promise<void>((done) => (free = done)));
      });
    await startScenes(engine, (registry) => [level("meadow"), level("cave")].forEach((one) => registry.register(one)), "meadow");
    const shown = async () => {
      await session.handle.advance(1, 1 / 60);
      const slots = [...session.container.querySelectorAll<HTMLElement>('[data-gwen-slot="wall"]')];
      return slots.filter(({ style }) => style.visibility !== "hidden").map((slot) => slot.textContent);
    };
    await shown();
    const moving = engine.run(() => useScenes()).replace("cave");
    await new Promise((done) => setTimeout(done, 0));
    expect([await shown(), await shown()]).toEqual([["meadow"], ["meadow"]]);
    free();
    await moving;
    expect(await shown()).toEqual(["cave"]);
    expect(told).toEqual([]);
  },
);
