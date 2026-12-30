import { defineActor, useTransform } from "#gwen/actor";
import { onCleanup } from "#gwen/core";
import { useBox, useImage } from "#gwen/visual";
import type { ImageLook, VisualHandle } from "@gwenjs/renderer-html/visual";

/** The handles of the pictures of the game, by the name the test gave. */
export const handles = new Map<string, VisualHandle<ImageLook>>();
/** What turns each actor, by the same name. */
export const turns = new Map<string, (rotation: number) => void>();

/** An actor drawn as one picture, over a green box when `under` is set. */
export const Picture = defineActor((props: { name: string; look: ImageLook; under?: boolean }) => {
  if (props.under) useBox({ w: 64, h: 64, color: "#0f0" });
  handles.set(props.name, useImage(props.look));
  const transform = useTransform();
  turns.set(props.name, (rotation) => transform.rotateTo(rotation));
  onCleanup(() => document.body.setAttribute("data-gone", props.name));
});
