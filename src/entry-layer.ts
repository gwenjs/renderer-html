/** @file What `./visual` and `./hud` share: a layer of the renderer. */

import type { useEngine } from "#gwen/core";
import "./augment.js";
import type { HTMLLayer, HTMLLayerDef } from "./html-layer.js";
import { layerKeepers } from "./html-renderer-service.js";

type Engine = ReturnType<typeof useEngine>;

/**
 * Add a layer that takes no click to the renderer whose service has these `layers`. `ready` runs
 * before the extensions are told: one of them may use the layer at once.
 */
export function addEntryLayer(
  engine: Engine,
  layers: object,
  name: string,
  def: HTMLLayerDef,
  ready?: (layer: HTMLLayer) => void,
): HTMLLayer | undefined {
  const layer = layerKeepers.get(layers)?.add(name, def);
  if (layer === undefined) return undefined;
  layer.element.style.pointerEvents = "none";
  ready?.(layer);
  engine.hooks.callHook("renderer-html:layer-added", layer.view);
  return layer;
}
