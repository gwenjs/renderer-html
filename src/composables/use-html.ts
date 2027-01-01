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
import type { IGwenScope } from "@gwenjs/schema";
import { HTMLHandleImpl, type HTMLRendererHandle } from "../html-handle.js";
import { ownLayer } from "../freeze.js";
import type { HTMLRendererService } from "../html-renderer-service.js";
import { followScope } from "../scene-block.js";

/** The game has an overlay or a `keepAlive` scene: a scope can be covered or asleep. */
const SCOPED =
  (typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true) ||
  (typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true);
/** Module flag of `htmlFreezeCovered`, declared in `module.ts`: no define means on. */
declare const __GWEN_HTML_FREEZE_COVERED__: boolean | undefined;
const FREEZE =
  typeof __GWEN_HTML_FREEZE_COVERED__ !== "undefined" ? __GWEN_HTML_FREEZE_COVERED__ : true;

/** The scene, when `scope` is its `onEnter`: a scope named `entry` (a zone of `useZones` is `zone:<name>`). */
const entryOf = ({ meta, parent }: IGwenScope): IGwenScope | null =>
  meta.type === "zone" && meta.name === "entry" ? parent : null;

/**
 * The id of what owns the slots asked for in `scope`: a scene, an actor, a system, a plugin or a zone.
 * `onEnter` runs in a scope of its own and is the scene. A state of `useStates` has the id of its actor.
 */
const ownerOf = (scope: IGwenScope): string => (entryOf(scope) ?? scope).meta.id;

/**
 * A handle for what runs in `owner`, and what ends it with that scope. `./visual` makes one later too, when a
 * viewport comes.
 * @internal
 */
export function openHandle(
  service: HTMLRendererService,
  layer: string,
  slotKey: string,
  owner: IGwenScope | null,
): { readonly handle: HTMLRendererHandle; end(): void } {
  const handle = service.allocateHandle(layer, slotKey);
  if (owner !== null && handle instanceof HTMLHandleImpl) {
    handle._id += `\0${ownerOf(owner)}`;
    handle._scene = owner.scene ?? undefined;
  }
  // Inert under a modal overlay, hidden while asleep: the slots follow the scope that called useHTML.
  const unfollow =
    SCOPED && handle instanceof HTMLHandleImpl ? followScope(handle, owner) : undefined;
  // `freezeCoveredUi`: the layer holds a slot of this scene.
  const scene = FREEZE ? owner?.scene : undefined;
  const unown = scene ? ownLayer(service, layer, scene) : undefined;
  return {
    handle,
    end() {
      unfollow?.();
      unown?.();
      // The handle dies with its scope: a call made later draws nothing.
      if (handle instanceof HTMLHandleImpl) handle._end(owner !== null && entryOf(owner) !== null);
      else handle.unmount();
    },
  };
}

/**
 * Returns an HTMLRendererHandle (an `HTMLHandle` plus `follow(entity)`) backed by the named layer
 * in the HTML renderer.
 * The handle is automatically unmounted when the actor is destroyed.
 *
 * @param layerName - The layer name declared in gwen.config.ts. When omitted,
 *                    the first declared layer is used (by declaration order).
 * @param slotKey   - The name of the slot. Each scene, actor, system, plugin or zone has its own slot for a
 *                    key; two calls of one owner with the same key share one. `onEnter` is the scene, and a
 *                    state of `useStates` is its actor.
 *
 * @throws {GwenPluginNotFoundError} If `@gwenjs/renderer-html` is not installed.
 * @throws {UnknownLayerError}       If `layerName` was not declared in the renderer config.
 */
export function useHTML(layerName?: string, slotKey?: string): HTMLRendererHandle {
  const service = useEngine("useHTML").inject("renderer:html");
  const resolvedLayer = layerName ?? Object.keys(service.layers)[0];
  const { handle, end } = openHandle(service, resolvedLayer, slotKey ?? "", getCurrentScope());
  onCleanup(end);
  return handle;
}
