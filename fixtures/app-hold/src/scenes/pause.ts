import { defineScene, onEnter, useSystem } from "#gwen/scene";
import { defineSystem, onUpdate } from "#gwen/system";

/** Spawns the coin in the first update of the menu, when the spec asks for it. */
const Menu = defineSystem("menu", () => {
  let done = false;
  onUpdate(() => {
    if (!done && window.holdLab?.where === "update") window.holdLab.spawn?.();
    done = true;
  });
});

/** A modal overlay holds the simulation. The coin is spawned in the hold. */
export const Pause = defineScene(
  "pause",
  () => {
    useSystem(Menu());
    onEnter(() => {
      if (window.holdLab?.where === "enter") window.holdLab.spawn?.();
    });
  },
  { overlay: "modal" },
);
