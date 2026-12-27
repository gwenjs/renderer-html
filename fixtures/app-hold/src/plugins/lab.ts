import { definePlugin } from "@gwenjs/kit/plugin";
import type { NavigationResult } from "@gwenjs/schema";

/** What the Playwright spec drives: the scene navigator of the page's engine. */
export interface HoldLab {
  pause(): Promise<NavigationResult>;
  back(): Promise<NavigationResult>;
  /** Spawns a coin owned by the level, so it outlives the modal. The level writes it. */
  spawn?: () => void;
}

declare global {
  interface Window {
    holdLab?: HoldLab;
  }
}

export default definePlugin(() => ({
  name: "hold:lab",
  setup(engine) {
    window.holdLab = {
      pause: () => engine.inject("scenes").push("pause"),
      back: () => engine.inject("scenes").back(),
    };
  },
}));
