import { defineScene } from "#gwen/scene";
import { drawLevel } from "../level.js";

/** A `push` keeps it asleep. */
export const Meadow = defineScene("meadow", () => drawLevel("#f00", -300), { keepAlive: true });
