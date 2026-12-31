import { useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
import { Picture } from "../actors/picture.js";
import { NEXT } from "../next.js";

export const Over = defineScene(
  "over",
  () => {
    const pictures = useActor(Picture);
    onEnter(() => void pictures.spawn({ name: "over", look: { image: NEXT, w: 40 } }));
  },
  { overlay: "modal" },
);
