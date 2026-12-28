import { defineScene, onPreload } from "#gwen/scene";
import { preloadImage } from "#gwen/visual";
import { drawNext, NEXT } from "../next.js";

/** Its picture is there before its first frame. */
export const Ready = defineScene("ready", () => {
  onPreload(() => preloadImage(NEXT));
  drawNext();
});
