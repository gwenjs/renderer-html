import { definePlugin } from "@gwenjs/kit/plugin";
import type { NavigationResult } from "@gwenjs/schema";

/** What the Playwright spec drives: the scene navigator of the page's engine. */
export interface HoldLab {
  pause(): Promise<NavigationResult>;
  back(): Promise<NavigationResult>;
  /** Spawns a coin owned by the level, so it outlives the modal. The level writes it. */
  spawn?: () => void;
  /** Where the menu spawns its coin: in its `onEnter`, or in its first update. @default "enter" */
  where: "enter" | "update";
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
      where: "enter",
      pause: () => engine.inject("scenes").push("pause"),
      back: () => engine.inject("scenes").back(),
    };
  },
}));
