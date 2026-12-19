import { defineScene, onEnter } from "#gwen/scene";
import { useHTML } from "@gwenjs/renderer-html";

declare global {
  interface Window {
    /** Clicks that reached the shop button. */
    shopClicks?: number;
  }
}

/** Three `useHTML` slots, one of them the shop button `#game-btn`. */
export const Level = defineScene("level", () => {
  const shop = useHTML("hud", "shop");
  const coins = useHTML("hud", "coins");
  const hp = useHTML("hud", "hp");
  onEnter(() => {
    window.shopClicks = 0;
    const button = document.createElement("button");
    button.id = "game-btn";
    button.textContent = "Shop";
    button.style.cssText = "position:absolute;left:40px;top:40px;width:120px;height:40px;pointer-events:auto";
    button.addEventListener("click", () => {
      window.shopClicks = (window.shopClicks ?? 0) + 1;
    });
    shop.mount(button);
    coins.mount('<span style="position:absolute;left:40px;top:100px">Coins 12</span>');
    hp.mount('<span style="position:absolute;left:40px;top:130px">HP 3</span>');
  });
});
