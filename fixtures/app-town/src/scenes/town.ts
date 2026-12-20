import { defineScene } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

declare global {
  interface Window {
    /** Clicks that reached the Town's shop button. */
    townClicks?: number;
  }
}

/** A kept Town with the shop button `#town-shop`, mounted once: `back()` wakes the same node. */
export const Town = defineScene(
  "town",
  () => {
    window.townClicks = 0;
    const button = document.createElement("button");
    button.id = "town-shop";
    button.textContent = "Shop";
    button.style.cssText =
      "position:absolute;left:40px;top:40px;width:120px;height:40px;pointer-events:auto";
    button.addEventListener("click", () => {
      window.townClicks = (window.townClicks ?? 0) + 1;
    });
    useHTML("hud", "shop").mount(button);
  },
  { keepAlive: true },
);
