import { defineScene } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

/** A sheet that covers its viewport, in half of the light: a pixel that two sheets share is seen. */
const sheet = (color: string): string =>
  `<div style="position:absolute;left:-3000px;top:-3000px;width:6000px;height:6000px;background:${color}"></div>`;

export const Views = defineScene("views", () => {
  for (const kind of ["world", "screen"]) {
    useHTML(`${kind}-main`, "sheet").mount(sheet("rgba(0,255,0,.5)"));
    useHTML(`${kind}-right`, "sheet").mount(sheet("rgba(0,0,255,.5)"));
  }
});
