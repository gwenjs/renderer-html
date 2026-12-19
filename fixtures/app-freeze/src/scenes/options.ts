import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** A modal with no `freezeCoveredUi`: the UI under it keeps running. */
export const Options = defineScene(
  "options",
  () => {
    const menu = useHTML("menu", "options");
    onEnter(() => menu.mount("<b>Options</b>"));
  },
  { overlay: "modal" },
);
