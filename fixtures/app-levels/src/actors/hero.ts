import { defineActor, useEntityId, useTransform } from "#gwen/actor";
import { useHTML } from "@gwenjs/renderer-html";

/** A square that follows its actor. */
export const Hero = defineActor((props: { color: string }) => {
  useTransform();
  const id = useEntityId();
  const html = useHTML("world", "hero");
  html.mount(`<div style="width:40px;height:40px;background:${props.color}"></div>`);
  html.follow(id);
});
