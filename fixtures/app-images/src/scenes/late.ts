import { defineScene } from "#gwen/scene";
import { drawNext } from "../next.js";

/** The same scene with no preload: its picture comes when it can. */
export const Late = defineScene("late", drawNext);
