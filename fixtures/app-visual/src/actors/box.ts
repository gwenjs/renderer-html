import { defineActor } from "#gwen/actor";
import { useBox } from "@gwenjs/renderer-html/visual";
import type { BoxLook } from "@gwenjs/renderer-html/visual";

/** An actor drawn as `looks`, from the first to the last. */
export const Drawn = defineActor((props: { looks: readonly BoxLook[] }) => {
  for (const look of props.looks) useBox(look);
});
