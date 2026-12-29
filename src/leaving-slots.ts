/**
 * @file The world slots of a scene that ended, kept in the page until the next picture.
 *
 * A scene ends between two pictures, and the slots of the next one are hidden until the camera
 * transform: without the old ones, the browser paints an empty world. Only a scene that a navigation
 * leaves (`open`) keeps its slots: an actor that ends while its scene plays is gone at once.
 */

import type { GwenErrorBusBase } from "@gwenjs/schema";
import type { HTMLLayer } from "./html-layer.js";
import { guardSlot } from "./scene-block.js";

/** Code reported on `engine.errors` when the cleanup of a framework content throws. */
export const CONTENT_CLEANUP_FAILED = "RENDERER_HTML:CONTENT_CLEANUP_FAILED";

interface LeavingSlot {
  readonly layer: HTMLLayer;
  readonly slot: HTMLDivElement;
  /** The cleanups of its framework content, not run yet: the picture needs the content. */
  readonly cleanups: (() => void)[];
}

/** @internal One per renderer, shared by its handles. */
export class LeavingSlots {
  /** A navigation is leaving a scene. */
  open = false;
  private readonly _slots = new Map<string, LeavingSlot>();

  constructor(
    private readonly _layers: ReadonlyMap<string, HTMLLayer>,
    private readonly _errors: GwenErrorBusBase | undefined,
  ) {}

  /** The next render has old slots to take away, or new ones to show. */
  get waiting(): boolean {
    if (this._slots.size > 0) return true;
    for (const layer of this._layers.values()) if (layer.hidesNew) return true;
    return false;
  }

  /**
   * Keep the slot `id` of `layer` and its content. `false`, and nothing is kept, when no scene is
   * leaving or when the page does not show the slot. Two handles of one owner can share a slot: the
   * second one adds its cleanup.
   */
  take(layer: HTMLLayer, id: string, cleanup: (() => void) | undefined): boolean {
    if (!this.open) return false;
    const key = `${layer.layerName}\0${id}`;
    const slot = layer.detach(id);
    if (slot !== undefined) {
      this._drop(key);
      guardSlot(slot);
      this._slots.set(key, { layer, slot, cleanups: [] });
    }
    const left = this._slots.get(key);
    if (left === undefined) return false;
    if (cleanup !== undefined) left.cleanups.push(cleanup);
    return true;
  }

  /** Run the cleanups that wait. The slots stay. */
  clean(): void {
    for (const left of this._slots.values()) this._clean(left);
  }

  /** Clean and remove every slot, or the ones of `layer`. */
  drop(layer?: HTMLLayer): void {
    for (const [key, left] of this._slots)
      if (layer === undefined || left.layer === layer) this._drop(key);
  }

  private _drop(key: string): void {
    const left = this._slots.get(key);
    if (left === undefined) return;
    this._slots.delete(key);
    this._clean(left);
    left.slot.remove();
    left.slot.replaceChildren();
  }

  private _clean(left: LeavingSlot): void {
    for (const cleanup of left.cleanups.splice(0)) {
      try {
        cleanup();
      } catch (error) {
        this._errors?.emit({
          level: "error",
          code: CONTENT_CLEANUP_FAILED,
          message: `The cleanup of a content of the layer "${left.layer.layerName}" threw.`,
          error,
        });
      }
    }
  }
}
