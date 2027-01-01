/**
 * @file What a slot looks like while the scope that owns its handle does not run.
 *
 * Covered (a modal overlay is above the scene): the slot is `inert` and `aria-hidden`, and a
 * capture listener stops pointer and key events (a browser without `inert`, an event dispatched by
 * script). Asleep (a `keepAlive` scene left by `push`): the same, plus `hidden`, which a world layer
 * writes with the next picture. No per-frame work
 * and no engine hook: the scope tells its state changes (`onStateChange`).
 *
 * Reached only behind `__GWEN_SCENE_STACK__ || __GWEN_SCENE_KEEPALIVE__`: a game with no overlay
 * and no kept scene carries only `guardSlot`, for the slots of a scene that ended. A game with no
 * kept scene carries no `hidden` write.
 */

import type { GwenScopeState, IGwenScope } from "@gwenjs/schema";

/** The game has a `keepAlive` scene: a scope can be asleep. */
export const KEEPALIVE =
  typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true;

/** `1`: covered by a modal overlay. `2`: asleep (`keepAlive`). `undefined`: the owner runs. */
export type SlotBlock = 1 | 2 | undefined;

/** The part of a handle this file writes. */
export interface BlockTarget {
  /** @internal The state written on every slot the handle creates. */
  _block: SlotBlock;
  /** @internal The slot the handle used last, `undefined` once unmounted. */
  _live: HTMLElement | undefined;
  /**
   * @internal The scene went to sleep or woke. `true`: the slot shows until the next picture, with
   * the level that it leaves.
   */
  _doze(asleep: boolean): boolean;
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

/** Stop the pointer and key events of `slot`. Idempotent. */
export function guardSlot(slot: HTMLElement): void {
  for (const type of GUARDED) slot.addEventListener(type, stop, true);
}

/** Write `block` on `slot`. Idempotent. */
export function blockSlot(slot: HTMLElement, block: SlotBlock): void {
  if (block === undefined) {
    slot.removeAttribute("inert");
    slot.removeAttribute("aria-hidden");
    if (KEEPALIVE) slot.removeAttribute("hidden");
    for (const type of GUARDED) slot.removeEventListener(type, stop, true);
    return;
  }
  slot.setAttribute("inert", "");
  slot.setAttribute("aria-hidden", "true");
  if (KEEPALIVE) {
    if (block === 2) slot.setAttribute("hidden", "");
    else slot.removeAttribute("hidden");
  }
  guardSlot(slot);
}

/**
 * Make the slots of `handle` follow the state of `scope`, the scope that called `useHTML()`.
 * A scene, and every system, actor and entry scope it owns, is `covered` or `asleep` with it.
 * Returns the function that stops following.
 */
export function followScope(
  handle: BlockTarget,
  scope: IGwenScope | null,
): (() => void) | undefined {
  if (scope === null) return undefined;
  const blockOf = (state: GwenScopeState): SlotBlock =>
    state === "covered" ? 1 : KEEPALIVE && state === "asleep" ? 2 : undefined;
  // Written by the slot once there is one: no scene goes to sleep now.
  const now = blockOf(scope.state);
  if (now !== undefined) handle._block = now;
  return scope.onStateChange((state) => {
    const block = blockOf(state);
    const before = handle._block;
    if (before === block) return;
    handle._block = block;
    const shown = KEEPALIVE && (block === 2 || before === 2) && handle._doze(block === 2);
    if (handle._live !== undefined) blockSlot(handle._live, shown ? 1 : block);
  });
}
