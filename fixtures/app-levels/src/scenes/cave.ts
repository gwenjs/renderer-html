import { defineScene } from "#gwen/scene";
import { drawLevel } from "../level.js";

export const Cave = defineScene("cave", () => drawLevel("#00f", 200));
