import { useActor } from "#gwen/actor";
import { onEnter } from "#gwen/scene";
import { Picture } from "./actors/picture.js";

export const NEXT = { kind: "image", key: "next", url: "/next.png" } as const;

/** What both next scenes draw: the picture over a green box of the same size. */
export function drawNext() {
  const pictures = useActor(Picture);
  onEnter(() => void pictures.spawn({ name: "next", look: { image: NEXT, w: 64, h: 64 }, under: true }));
}
