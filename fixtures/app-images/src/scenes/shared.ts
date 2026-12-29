import { pictureOf } from "@gwenjs/renderer-core";
import { useEngine } from "#gwen/core";
import { defineScene, onPreload } from "#gwen/scene";
import { drawNext, NEXT } from "../next.js";

/** Its picture is preloaded by another plugin, under a key of its own: `@gwenjs/assets` does this. */
export const Shared = defineScene("shared", () => {
  const engine = useEngine();
  onPreload(() => pictureOf(engine, { ...NEXT, key: "of-assets" }).ready);
  drawNext();
});
