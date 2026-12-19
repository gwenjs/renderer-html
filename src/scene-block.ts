/**
 * @file What a slot looks like while a modal overlay covers the scope that owns its handle.
 *
 * Covered: the slot is `inert` and `aria-hidden`, and a capture listener stops pointer and key
 * events (a browser without `inert`, an event dispatched by script). No per-frame work and no
 * engine hook: the scope tells its state changes (`onStateChange`).
 *
 * Reached only behind `__GWEN_SCENE_STACK__`: a game with no overlay carries none of this file.
 */

import type { GwenScopeState, IGwenScope } from "@gwenjs/schema";

/** `1`: covered by a modal overlay. `undefined`: the owner runs. */
export type SlotBlock = 1 | undefined;

/** The part of a handle this file writes. */
export interface BlockTarget {
  /** @internal The state written on every slot the handle creates. */
  _block: SlotBlock;
  /** @internal The slot the handle used last, `undefined` once unmounted. */
  _live: HTMLElement | undefined;
}

const GUARDED = [
  "click",
  "dblclick",
  "contextmenu",
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "touchstart",
  "touchend",
  "keydown",
  "keyup",
] as const;

/** One shared listener: adding it twice to a slot is a no-op, removing it once removes it. */
function stop(event: Event): void {
  event.stopImmediatePropagation();
  event.preventDefault();
}

/** Write `block` on `slot`. Idempotent. */
export function blockSlot(slot: HTMLElement, block: SlotBlock): void {
  if (block === undefined) {
    slot.removeAttribute("inert");
    slot.removeAttribute("aria-hidden");
    for (const type of GUARDED) slot.removeEventListener(type, stop, true);
    return;
  }
  slot.setAttribute("inert", "");
  slot.setAttribute("aria-hidden", "true");
  for (const type of GUARDED) slot.addEventListener(type, stop, true);
}

/**
 * Make the slots of `handle` follow the state of `scope`, the scope that called `useHTML()`.
 * A scene, and every system, actor and entry scope it owns, is `covered` with it.
 * Returns the function that stops following.
 */
export function followScope(
  handle: BlockTarget,
  scope: IGwenScope | null,
): (() => void) | undefined {
  if (scope === null) return undefined;
  const write = (state: GwenScopeState): void => {
    const block: SlotBlock = state === "covered" ? 1 : undefined;
    if (handle._block === block) return;
    handle._block = block;
    if (handle._live !== undefined) blockSlot(handle._live, block);
  };
  write(scope.state);
  return scope.onStateChange(write);
}
