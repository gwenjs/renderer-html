import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** A game with HTML UI and no overlay scene: the build defines `__GWEN_SCENE_STACK__` false. */
export const Level = defineScene("level", () => {
  const hud = useHTML("hud", "hp");
  onEnter(() => hud.mount("<span>HP 3</span>"));
});
