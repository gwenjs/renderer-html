/**
 * @file `@gwenjs/renderer-html/hud`: the texts a game asks for, whatever the renderer, fixed in a
 * corner of the screen. The types are those of `#gwen/hud` (`@gwenjs/schema`).
 */

import { onCleanup, useEngine } from "#gwen/core";
import type { HudEntry } from "@gwenjs/schema";
import { addEntryLayer, followOwner } from "./entry-layer.js";

// Under strict pnpm, a game cannot import `@gwenjs/schema`.
export type { HudEntry } from "@gwenjs/schema";

type Corner = Parameters<HudEntry["useHudText"]>[1];

/** `:where` weighs nothing: any rule of the game wins, whatever the order of the sheets. */
const STYLE =
  ":where([data-gwen-hud]){font:22px monospace;white-space:pre;color:#fff;" +
  "text-shadow:1px 1px #000,-1px -1px #000,1px -1px #000,-1px 1px #000,0 0 3px #000}";

/** The two corners of each renderer, by the `layers` record of its service. */
const shelves = new WeakMap<object, Record<Corner, HTMLElement>>();

function cornersOf(engine: ReturnType<typeof useEngine>): Record<Corner, HTMLElement> {
  const { layers } = engine.inject("renderer:html");
  const known = shelves.get(layers);
  if (known !== undefined) return known;
  const sheet = document.createElement("style");
  sheet.textContent = STYLE;
  const corner = (side: string): HTMLElement => {
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;top:12px;${side}:16px;text-align:${side}`;
    return el;
  };
  const corners = { "top-left": corner("left"), "top-right": corner("right") };
  shelves.set(layers, corners);
  const layer = addEntryLayer(engine, layers, "gwen:hud", { order: 100 });
  if (layer !== undefined) {
    layer.element.style.position = "absolute";
    layer.element.style.inset = "0";
    layer.element.append(sheet, ...Object.values(corners));
  }
  return corners;
}

/**
 * Shows a text in a corner of the screen, under the texts made there before it. Call it in the
 * factory of an actor, a system or a scene: the text goes away with it.
 */
export const useHudText: HudEntry["useHudText"] = (name, corner) => {
  const engine = useEngine("useHudText");
  const el = document.createElement("div");
  onCleanup(() => el.remove());
  el.dataset.gwenHud = name;
  // `display`, not `visibility`: a hidden text keeps no empty line in the corner.
  followOwner(engine, (shown) => void (el.style.display = shown ? "" : "none"));
  cornersOf(engine)[corner].append(el);
  return { set: (text) => void (el.textContent = text) };
};
