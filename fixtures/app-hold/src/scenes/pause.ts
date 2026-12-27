import { defineScene, onEnter } from "#gwen/scene";

/** A modal overlay holds the simulation. The coin is spawned in the hold. */
export const Pause = defineScene("pause", () => onEnter(() => window.holdLab?.spawn?.()), {
  overlay: "modal",
});
