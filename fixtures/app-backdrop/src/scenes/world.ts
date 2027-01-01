import { useActor, useActorLookup } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene } from "#gwen/scene";
import { onUpdate } from "#gwen/system";
import type { EntityId } from "@gwenjs/schema";
import { useHTML } from "@gwenjs/renderer-html";
import { Drawer } from "../actors/drawer.js";

/** The game: the test asks for what is on it. */
export const World = defineScene("world", () => {
  // At the left of the screen, under and over the backdrops.
  for (const [layer, color, left] of [["sky", "#111", 0], ["hud", "#eee", 20]] as const)
    useHTML(layer, "mark").mount(`<i style="position:absolute;left:${left}px;top:140px;width:20px;height:20px;background:${color}"></i>`);
  const drawers = useActor(Drawer);
  const lookup = useActorLookup(Drawer);
  const errors: string[] = [];
  useEngine().errors.on(({ code, message }) => errors.push(`${code} ${message}`));
  const ids: EntityId[] = [];
  const idOf = (at: number): EntityId => ids[at] ?? ids[0];
  // An actor made between two frames belongs to no scene: it is made in a frame of this one.
  const asked: (() => void)[] = [];
  onUpdate(() => {
    for (const run of asked.splice(0)) run();
  });
  const step = (): Promise<void> => new Promise((done) => asked.push(done));
  Object.assign(globalThis.__backdrops, {
    errors: () => errors,
    async add(drawn) {
      await step();
      return ids.push(drawers.spawn(drawn)) - 1;
    },
    set: (at, map, change) => lookup.get(idOf(at))?.handles[map]?.set(change),
    remove: (at) => drawers.despawn(idOf(at)),
    async drawn() {
      for (let i = 0; i < 3; i += 1) await step();
      for (let i = 0; i < 2; i += 1) await new Promise((done) => requestAnimationFrame(done));
    },
  } satisfies typeof globalThis.__backdrops);
});
