import { defineActor, useEntityId } from "#gwen/actor";
import { useBox } from "#gwen/visual";
import { useHTML } from "@gwenjs/renderer-html";
import { SHAPES } from "../shapes.js";

/** An element whose middle is the place of its slot. */
export function mark(layer: string, { color, size: [w, h] }: { color: string; size: readonly [number, number] }) {
  const handle = useHTML(layer, color);
  handle.mount(
    `<div style="position:absolute;left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;background:${color}"></div>`,
  );
  return handle;
}

/** A look of `#gwen/visual`, or a slot that follows its actor. */
export const Drawn = defineActor(({ as }: { as: "look" | "followed" }) => {
  const shape = SHAPES[as];
  if (as === "look") useBox({ w: shape.size[0], h: shape.size[1], color: shape.color });
  else mark("world", shape).follow(useEntityId());
});
