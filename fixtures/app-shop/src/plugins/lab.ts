import { definePlugin } from "@gwenjs/kit/plugin";
import type { NavigationResult } from "@gwenjs/schema";

/** What the Playwright spec drives: the scene navigator of the page's engine. */
export interface ShopLab {
  pause(): Promise<NavigationResult>;
  back(): Promise<NavigationResult>;
}

declare global {
  interface Window {
    shopLab?: ShopLab;
  }
}

export default definePlugin(() => ({
  name: "shop:lab",
  setup(engine) {
    window.shopLab = {
      pause: () => engine.inject("scenes").push("pause"),
      back: () => engine.inject("scenes").back(),
    };
  },
}));
