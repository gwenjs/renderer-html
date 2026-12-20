import { definePlugin } from "@gwenjs/kit/plugin";
import type { NavigationResult } from "@gwenjs/schema";

/** What the Playwright spec drives: the scene navigator of the page's engine. */
export interface TownLab {
  house(): Promise<NavigationResult>;
  back(): Promise<NavigationResult>;
}

declare global {
  interface Window {
    townLab?: TownLab;
  }
}

export default definePlugin(() => ({
  name: "town:lab",
  setup(engine) {
    window.townLab = {
      house: () => engine.inject("scenes").push("house"),
      back: () => engine.inject("scenes").back(),
    };
  },
}));
