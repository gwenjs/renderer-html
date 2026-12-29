import { useActor } from "#gwen/actor";
import { onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";
import { useHTML } from "@gwenjs/renderer-html";
import { Hero } from "./actors/hero.js";

declare global {
  /** The door that the hero takes in the next update. */
  var __door: "meadow" | "cave" | undefined;
}

const Doors = defineSystem(() => {
  const scenes = useScenes();
  onUpdate(() => {
    const to = globalThis.__door;
    globalThis.__door = undefined;
    if (to !== undefined) void scenes.replace(to);
  });
});

/** What the two levels have: a sky on the screen, a wall and a hero at `x` in the world. */
export function drawLevel(color: string, x: number) {
  useHTML("sky", "sky").mount('<div style="width:100vw;height:100vh;background:#fff"></div>');
  const wall = useHTML("world", "wall");
  wall.mount(`<div style="width:100px;height:40px;background:${color}"></div>`);
  wall.syncWorldPosition(x, 0);
  const heroes = useActor(Hero);
  useSystem(Doors());
  onEnter(() => void heroes.spawn({ color }, { at: [x, 100] }));
}
