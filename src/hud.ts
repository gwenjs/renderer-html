/**
 * @file `@gwenjs/renderer-html/hud`: the texts a game asks for, whatever the renderer, fixed in a
 * corner of the screen. The types are those of `#gwen/hud` (`@gwenjs/schema`).
 */

import { onCleanup, useEngine } from "#gwen/core";
import { GwenContextError, GwenContextErrorCodes } from "@gwenjs/kit";
import type { HudEntry } from "@gwenjs/schema";
import "./augment.js";
import { addEntryLayer, followOwner } from "./entry-layer.js";
import type { HTMLLayer } from "./html-layer.js";

// Under strict pnpm, a game cannot import `@gwenjs/schema`.
export type { HudEntry } from "@gwenjs/schema";

type Corner = Parameters<HudEntry["useHudText"]>[1];

const LAYER = "gwen:hud";

/** `:where` weighs nothing: a rule of some specificity, outside `@layer`, wins in any sheet. */
const STYLE =
  ":where([data-gwen-hud]){font:22px monospace;white-space:pre;color:#fff;" +
  "text-shadow:1px 1px #000,-1px -1px #000,1px -1px #000,-1px 1px #000,0 0 3px #000}";

/** What the texts of one renderer share. */
interface Shelf {
  layer: HTMLLayer | undefined;
  readonly corners: Record<Corner, HTMLElement>;
  /** How many texts were made: the key of the next one in the layer. */
  made: number;
}

/** By the `layers` record of the service. */
const shelves = new WeakMap<object, Shelf>();

function shelfOf(engine: ReturnType<typeof useEngine>): Shelf {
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
  const shelf: Shelf = { layer: undefined, corners, made: 0 };
  shelves.set(layers, shelf);
  // Bound to a viewport that does not exist: with none, the layer would go away with the first one.
  addEntryLayer(engine, layers, LAYER, { order: 100, viewportId: LAYER }, (layer) => {
    layer.element.style.position = "absolute";
    layer.element.style.inset = "0";
    layer.element.append(sheet, ...Object.values(corners));
    shelf.layer = layer;
  });
  return shelf;
}

/**
 * Shows a text in a corner of the screen, under the texts made there before it. Call it in the
 * factory of an actor, a system or a scene: the text goes away with it.
 */
export const useHudText: HudEntry["useHudText"] = (name, corner) => {
  const engine = useEngine("useHudText");
  let drop = (): void => {};
  try {
    onCleanup(() => drop());
  } catch (cause) {
    // The error of `onCleanup` names a function that the game did not call.
    throw new GwenContextError(GwenContextErrorCodes.OUTSIDE_CLEANUP_CONTEXT, "useHudText", {
      hint: "Call it in the factory of an actor, a system or a scene: the text goes away with it.",
      cause,
    });
  }
  const shelf = shelfOf(engine);
  const key = String(shelf.made++);
  // A slot of the layer, so that the stats count it, but placed by its corner.
  const el = shelf.layer?.allocate(key) ?? document.createElement("div");
  drop = () => shelf.layer?.release(key);
  el.style.cssText = "";
  el.dataset.gwenHud = name;
  // `display`, not `visibility`: a hidden text keeps no empty line in the corner.
  followOwner(engine, (shown) => void (el.style.display = shown ? "" : "none"));
  shelf.corners[corner].append(el);
  return { set: (text) => void (el.textContent = text) };
};
