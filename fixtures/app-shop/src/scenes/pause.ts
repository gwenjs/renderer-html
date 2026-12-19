import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** A modal pause menu, away from the shop button: a click on the button does not hit the menu. */
export const Pause = defineScene(
  "pause",
  () => {
    const menu = useHTML("menu", "pause");
    onEnter(() =>
      menu.mount(
        '<button id="resume" style="position:absolute;left:400px;top:300px;pointer-events:auto">Resume</button>',
      ),
    );
  },
  { overlay: "modal" },
);
