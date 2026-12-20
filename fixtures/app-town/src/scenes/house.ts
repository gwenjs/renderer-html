import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** A full scene pushed over the Town. Its UI is away from the shop button's place. */
export const House = defineScene("house", () => {
  const ui = useHTML("hud", "house");
  onEnter(() => ui.mount('<p id="house" style="position:absolute;left:400px;top:300px">House</p>'));
});
