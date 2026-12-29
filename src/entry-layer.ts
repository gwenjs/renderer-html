/** @file What `./visual` and `./hud` share: a layer of the renderer, and the life of an owner. */

import { onDisable, onEnable, useEntityId } from "#gwen/actor";
import { isEntityDormant } from "#gwen/core";
import type { useEngine } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";
import "./augment.js";
import type { HTMLLayer, HTMLLayerDef } from "./html-layer.js";
import { layerAdders } from "./html-renderer-service.js";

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
  const layer = layerAdders.get(layers)?.(name, def);
  if (layer === undefined) return undefined;
  layer.element.style.pointerEvents = "none";
  ready?.(layer);
  engine.hooks.callHook("renderer-html:layer-added", layer.view);
  return layer;
}

/**
 * Tell `show`, now and on each change, whether what the current scope owns is drawn: not while its
 * scene sleeps or it waits in its pool, but well under a modal overlay. `slotSleeps`: it is in a slot
 * of `useHTML`, which hides with its scene.
 */
export function followOwner(
  engine: Engine,
  show: (shown: boolean) => void,
  slotSleeps = false,
): void {
  const scope = getCurrentScope();
  const actor = scope?.meta.type === "actor";
  // At the start only in dev, for a hot replace. An actor with no component never reads as dormant.
  let waits = scope?.state === "dormant" || (actor && isEntityDormant(engine, useEntityId()));
  const tell = (): void => show(!waits && (slotSleeps || scope?.state !== "asleep"));
  tell();
  scope?.onStateChange((state) => {
    if (state === "dormant" || state === "active") waits = state === "dormant";
    tell();
  });
  if (!actor) return;
  const wait = (to: boolean) => (): void => {
    waits = to;
    tell();
  };
  // Under a modal overlay the state of an actor is `covered`, in its pool or not: its pool tells.
  onDisable(wait(true));
  onEnable(wait(false));
}
