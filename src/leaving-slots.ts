/**
 * @file One level or the other in each picture: what the world layers show while a navigation runs.
 *
 * A scene ends between two pictures, and the slots of the next one are hidden until the camera
 * transform: without the old ones, the browser paints an empty world. Only a scene that a navigation
 * leaves (`open`) keeps its slots until the next picture: an actor that ends while its scene plays is
 * gone at once. A `keepAlive` scene that goes to sleep is hidden with that picture too.
 *
 * The next scene is built first, and can load for several pictures: its slots stay hidden until the
 * scene in place is left (`arriving`). An overlay takes the place of nothing: it is never `arriving`.
 */

import type { GwenErrorBusBase, GwenSceneName, ScenePreloadEvent } from "@gwenjs/schema";
import type { HTMLLayer } from "./html-layer.js";
import { blockSlot, guardSlot, KEEPALIVE } from "./scene-block.js";

/** Code reported on `engine.errors` when the cleanup of a framework content throws. */
export const CONTENT_CLEANUP_FAILED = "RENDERER_HTML:CONTENT_CLEANUP_FAILED";

interface LeavingSlot {
  readonly layer: HTMLLayer;
  readonly slot: HTMLDivElement;
  /** Made in the `onEnter` of a scene that went to sleep: a part of that level only. */
  readonly entry: boolean;
  /** The cleanups of its framework content, not run yet: the picture needs the content. */
  readonly cleanups: (() => void)[];
}

/** @internal One per renderer, shared by its handles. */
export class LeavingSlots {
  /** A navigation is leaving a scene. */
  open = false;
  /** The hold of a navigation is on, and the engine is not stopping. Set by the plugin. */
  navigating = (): boolean => false;
  /**
   * The scene that comes in, while the one it replaces is still there. After a navigation that is
   * refused it names a scene that is gone, and has no slot: the next navigation writes it again.
   */
  arriving: GwenSceneName | undefined;
  /** The scene that a navigation takes away: the overlays above it leave first. */
  private _from: GwenSceneName | undefined;
  private readonly _slots = new Map<string, LeavingSlot>();
  /** The slots of a scene that went to sleep since the last picture: still shown. */
  private readonly _dozing = new Set<HTMLDivElement>();
  /** A slot went away at once since the last picture. */
  private _lost = false;

  constructor(
    private readonly _layers: ReadonlyMap<string, HTMLLayer>,
    private readonly _errors: GwenErrorBusBase | undefined,
  ) {}

  /** `scene:preload`: a scene loads, and the scene in place plays on. */
  loads({ from, to, kind }: Pick<ScenePreloadEvent, "from" | "to" | "kind">): void {
    if (kind === "scene" && from !== null) this.goes(from, to);
    else this._from = this.arriving = undefined;
  }

  /** `scene:transition:leave`, which a game with no preload tells too: `to` takes the place of `from`. */
  goes(from: GwenSceneName, to: GwenSceneName): void {
    this._from = from;
    this.arriving = from === to ? undefined : to;
  }

  /** `scene:leave` or `scene:sleep`: the scene `name` is not in place any more. */
  gone(name: GwenSceneName): void {
    this.open = false;
    if (name === this._from) this._from = this.arriving = undefined;
  }

  /**
   * `scene:enter`: whatever the hooks before it told, no scene is awaited any more. `true`: the page
   * has no whole level of before, as it failed to enter or was dropped with no picture in between.
   * The new one shows at once then, or the browser could paint an empty world.
   */
  entered(): boolean {
    this._from = this.arriving = undefined;
    if (!this._bare()) return false;
    this.drop();
    return true;
  }

  /** Something went away since the last picture, and the page has no whole level of before. */
  private _bare(): boolean {
    if (!this._lost) return false;
    for (const slot of this._dozing) if (slot.parentNode !== null) return false;
    for (const left of this._slots.values()) if (!left.entry) return false;
    return true;
  }

  /** The next render has old slots to take away, or new ones to show. */
  get waiting(): boolean {
    if (this._slots.size > 0 || this._dozing.size > 0) return true;
    for (const layer of this._layers.values()) if (layer.hidesNew) return true;
    return false;
  }

  /**
   * Keep the slot `id` of `layer` and its content. `false`, and nothing is kept, when no scene is
   * leaving or when the page does not show the slot. Two handles of one owner can share a slot: the
   * second one adds its cleanup. `entry`: the slot is of an `onEnter`, which ends too when a navigation
   * puts its scene to sleep.
   */
  take(layer: HTMLLayer, id: string, cleanup: (() => void) | undefined, entry: boolean): boolean {
    if (!(this.open || entry) || !this.navigating()) {
      this._lost = true;
      return false;
    }
    const key = `${layer.layerName}\0${id}`;
    const slot = layer.detach(id);
    if (slot !== undefined) {
      this._drop(key);
      guardSlot(slot);
      this._slots.set(key, { layer, slot, entry: !this.open, cleanups: [] });
    }
    const left = this._slots.get(key);
    if (left === undefined) return false;
    if (cleanup !== undefined) left.cleanups.push(cleanup);
    return true;
  }

  /**
   * The scene of `slot` went to sleep, or woke: a world layer hides or shows it with the next picture.
   * `true`: it shows until then. It wakes at once in a bare page: its `onEnter` can be slow.
   */
  doze(layer: HTMLLayer, slot: HTMLDivElement | undefined, asleep: boolean): boolean {
    if (asleep) {
      this._from = this.arriving = undefined; // `scene:sleep` can come late, behind a slow listener
      if (slot === undefined || !layer.shows(slot)) return false;
      this._dozing.add(slot);
      return true;
    }
    if (slot !== undefined && !this._dozing.delete(slot) && !this._bare()) layer.unplace(slot);
    return false;
  }

  /** Run the cleanups that wait. The slots stay. */
  clean(): void {
    for (const left of this._slots.values()) this._clean(left);
  }

  /** The picture is placed: hide what went to sleep, clean and remove what ended. */
  swap(): void {
    if (KEEPALIVE) for (const slot of this._dozing) blockSlot(slot, 2);
    this._dozing.clear();
    this._lost = false;
    this.drop();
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
