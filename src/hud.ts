/** @file `@gwenjs/renderer-html/hud`: not written yet, it shows nothing. */
import { useEngine } from "#gwen/core";
import type { HudEntry } from "@gwenjs/schema";

export type { HudEntry } from "@gwenjs/schema";

export const useHudText: HudEntry["useHudText"] = () => {
  useEngine("useHudText").inject("renderer:html");
  return { set: () => {} };
};
