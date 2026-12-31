import { useActor } from "#gwen/actor";
import { onEnter, onExit, onPreload, onTransitionExit, useScenes, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { useHTML } from "@gwenjs/renderer-html";
import { Crate, Guard } from "./actors/box.js";
import { Hero } from "./actors/hero.js";

declare global {
  /** The door that the hero takes in the next update. */
  var __door: "meadow" | "cave" | undefined;
  /** How it moves: `replace` when there is none. */
  var __verb: "push" | "back" | undefined;
  /** What takes a fifth of a second in a navigation. */
  var __slow: "preload" | "transition" | "exit" | undefined;
}

const Doors = defineSystem(() => {
  const scenes = useScenes();
  onUpdate(() => {
    const to = globalThis.__door;
    globalThis.__door = undefined;
    if (to === undefined) return;
    const verb = globalThis.__verb ?? "replace";
    void (verb === "back" ? scenes.back() : scenes[verb](to));
  });
});

const slow = (part: typeof globalThis.__slow) => async (): Promise<void> => {
  if (globalThis.__slow === part) await new Promise((done) => setTimeout(done, 200));
};

/** What the two levels have: a sky on the screen, then a wall, a hero, a crate and a guard at `x` in the world. */
export function drawLevel(color: `#${string}`, x: number) {
  useHTML("sky", "sky").mount('<div style="width:100vw;height:100vh;background:#fff"></div>');
  const wall = useHTML("world", "wall");
  wall.mount(`<div style="width:100px;height:40px;background:${color}"></div>`);
  wall.syncWorldPosition(x, 0);
  const heroes = useActor(Hero);
  const crates = useActor(Crate);
  const guards = useActor(Guard);
  useSystem(Doors());
  onPreload(slow("preload"));
  onTransitionExit(slow("transition"));
  onExit(slow("exit"));
  let first = true;
  onEnter(() => {
    if (!first) return; // a level that wakes has its actors
    first = false;
    heroes.spawn({ color }, { at: [x, 100] });
    crates.spawn({ color }, { at: [x + 20, 180] });
    guards.spawn({ color }, { at: [x + 80, 180] });
  });
}
