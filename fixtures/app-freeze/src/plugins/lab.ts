import { definePlugin } from "@gwenjs/kit/plugin";
import type { NavigationResult } from "@gwenjs/schema";

/** What the Playwright spec drives: the scene navigator of the page's engine. */
export interface FreezeLab {
  pause(): Promise<NavigationResult>;
  options(): Promise<NavigationResult>;
  back(): Promise<NavigationResult>;
}

declare global {
  interface Window {
    freezeLab?: FreezeLab;
  }
}

export default definePlugin(() => ({
  name: "freeze:lab",
  setup(engine) {
    window.freezeLab = {
      pause: () => engine.inject("scenes").push("pause"),
      options: () => engine.inject("scenes").push("options"),
      back: () => engine.inject("scenes").back(),
    };
  },
}));
