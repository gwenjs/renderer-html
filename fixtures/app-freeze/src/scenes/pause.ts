import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** The pause menu: a modal that freezes the UI it covers. */
export const Pause = defineScene(
  "pause",
  () => {
    const menu = useHTML("menu", "pause");
    onEnter(() => menu.mount("<b>Paused</b>"));
  },
  { overlay: "modal", freezeCoveredUi: true },
);
