import { defineScene } from "#gwen/scene";
import { drawLevel } from "../level.js";

export const Meadow = defineScene("meadow", () => drawLevel("#f00", -300));
