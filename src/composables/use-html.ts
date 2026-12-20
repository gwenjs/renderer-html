/**
 * @file useHTML composable — the primary DX entry point for HTML rendering.
 *
 * Call inside defineActor() to get an HTMLHandle for one entity.
 * The handle is automatically unmounted when the actor is destroyed.
 *
 * @example
 * ```ts
 * import { defineActor, onStart } from '@gwenjs/core/actor'
 * import { onUpdate } from '@gwenjs/core/system'
 *
 * export const HUDActor = defineActor(HUDPrefab, () => {
 *   const hud = useHTML('hud', String(entityId))
 *
 *   onStart(() => hud.mount('<HealthBar />'))
 *   onUpdate(() => hud.setVisible(Health.current[id] > 0))
 * })
 * ```
 */

import { onCleanup, useEngine } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";
import { HTMLHandleImpl, type HTMLRendererHandle } from "../html-handle.js";
import { ownLayer } from "../freeze.js";
import { followScope } from "../scene-block.js";

/** The game has an overlay or a `keepAlive` scene: a scope can be covered or asleep. */
const SCOPED =
  (typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true) ||
  (typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true);
/** Module flag of `htmlFreezeCovered`, declared in `module.ts`: no define means on. */
declare const __GWEN_HTML_FREEZE_COVERED__: boolean | undefined;
const FREEZE =
  typeof __GWEN_HTML_FREEZE_COVERED__ !== "undefined" ? __GWEN_HTML_FREEZE_COVERED__ : true;

/**
 * Returns an HTMLRendererHandle (an `HTMLHandle` plus `follow(entity)`) backed by the named layer
 * in the HTML renderer.
 * The handle is automatically unmounted when the actor is destroyed.
 *
 * @param layerName - The layer name declared in gwen.config.ts. When omitted,
 *                    the first declared layer is used (by declaration order).
 * @param slotKey   - A unique key for this entity's DOM slot (e.g. String(entityId)).
 *
 * @throws {GwenPluginNotFoundError} If `@gwenjs/renderer-html` is not installed.
 * @throws {UnknownLayerError}       If `layerName` was not declared in the renderer config.
 */
export function useHTML(layerName?: string, slotKey?: string): HTMLRendererHandle {
  const service = useEngine("useHTML").inject("renderer:html");
  const resolvedLayer = layerName ?? Object.keys(service.layers)[0];
  const handle = service.allocateHandle(resolvedLayer, slotKey ?? "");
  // Inert under a modal overlay, hidden while asleep: the slots follow the scope that called useHTML.
  const unfollow =
    SCOPED && handle instanceof HTMLHandleImpl ? followScope(handle, getCurrentScope()) : undefined;
  // `freezeCoveredUi`: the layer holds a slot of this scene.
  const scene = FREEZE ? getCurrentScope()?.scene : undefined;
  const unown = scene ? ownLayer(service, resolvedLayer, scene) : undefined;
  onCleanup(() => {
    unfollow?.();
    unown?.();
    handle.unmount();
    // The handle dies with its scope: a call made later draws nothing.
    if (handle instanceof HTMLHandleImpl) handle._dead = true;
  });
  return handle;
}
