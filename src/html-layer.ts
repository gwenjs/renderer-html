/**
 * @file HTMLLayer — manages a single named <div> container within the HTML renderer.
 *
 * Each entity that calls useHTML() receives an allocated slot (a child div) inside
 * this layer's root element. The layer element is mounted by LayerManager into the
 * game root container.
 *
 * For `coordinate: 'world'` layers, the layer uses a two-div structure:
 * - `element` (outer) — positioned and clipped to the viewport region
 * - inner div — hosts the camera transform; entity slots are children here
 *
 * For `coordinate: 'screen'` (or unset) layers with a `viewportId`, the outer div
 * is clipped to the viewport region but carries no camera transform.
 *
 * For `coordinate: 'screen'` (or unset) layers without a `viewportId`, no
 * transform is applied — the layer remains fullscreen (managed by LayerManager).
 */

import type { GwenSceneName, IGwenLogger } from "@gwenjs/schema";
import type { LayerDef } from "@gwenjs/renderer-core";
import type { HtmlLayerView } from "./extension.js";
import { NONE } from "./stretch.js";
import type { Stretch } from "./stretch.js";
import { turnOf } from "./turn.js";

/**
 * Layer definition for `@gwenjs/renderer-html`.
 * Extends the base `LayerDef` with an optional viewport binding.
 */
export interface HTMLLayerDef extends LayerDef {
  /**
   * Viewport this layer is bound to.
   * - Set   → layer clips (and for world layers, transforms) to this viewport's region.
   * - Unset → falls back to plugin-level `opts.viewportId`, then the first active viewport.
   */
  viewportId?: string;
}

/**
 * Template definition for a layer that is instantiated automatically for each
 * viewport added at runtime. `viewportId` is injected automatically — do not set it here.
 */
export type HTMLLayerTemplate = Omit<HTMLLayerDef, "viewportId">;

/** Where a viewport is in the game, in CSS pixels, before the page stretches it. Not always whole: it is whole in pixels of the screen. */
export interface ViewportPlace {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class HTMLLayer {
  /** The root <div> element for this layer. Mounted by LayerManager. */
  readonly element: HTMLDivElement;
  /**
   * For world layers: the inner camera-transform div (entity slots are appended here).
   * For screen layers: same reference as `element`.
   */
  private readonly _inner: HTMLDivElement;
  private readonly _slots = new Map<string, HTMLDivElement>();
  /**
   * Detached div returned by `allocate()` while the layer is suspended.
   * Writes to this div are silently discarded (it is never in the DOM).
   */
  private _dummySlot: HTMLDivElement | undefined;
  /**
   * When `true`, `allocate()` returns a detached dummy slot instead of creating
   * a real DOM node. Set by `setLayerVisible(false)`, cleared by `setLayerVisible(true)`.
   * Prevents handle operations (mount, syncWorldPosition…) from recreating slots
   * after a viewport:remove — entities must remount when the viewport returns.
   */
  private _suspended = false;
  /**
   * Tracks keys that have already received a suspension warning in the current
   * suspend cycle. Cleared on `setLayerVisible(true)` to allow a fresh warning
   * if the same key operates after a future `viewport:remove`.
   */
  private _warnedSuspendedKeys = new Set<string>();
  /**
   * World slots created since the last camera transform. They stay `visibility: hidden` until
   * `applyTransform` places the layer: a paint before it would show them at the previous camera.
   * By slot, the scene that made it: the one of a scene that comes in waits longer.
   * `setVisible()` acts on `display`, so a slot hidden by the game stays hidden after the reveal.
   */
  private readonly _unplaced = new Map<HTMLDivElement, GwenSceneName | undefined>();
  /** Slots a followed handle hides until its actor has a pose: the camera reveal skips them. */
  private readonly _held = new Set<HTMLDivElement>();
  /** Who wrote the last place of a slot: a followed pose (`true`) or the game (`false`). */
  private readonly _places = new WeakMap<HTMLDivElement, boolean>();
  private readonly _log: IGwenLogger | undefined;
  /** The place of the last camera transform, its zoom, and its turn in radians. */
  x = 0;
  y = 0;
  zoom = 1;
  turn = 0;
  /** Called when `turn` changes, for what stays upright in a layer that turns. */
  readonly turning = new Set<() => void>();
  readonly layerName: string;
  readonly def: HTMLLayerDef;
  /** The read-only view an extension gets of this layer: one frozen object for the layer's life. */
  readonly view: HtmlLayerView;

  /** @param stretch - Read on each `applyTransform`: how the page stretches the game now. */
  constructor(
    layerName: string,
    def: HTMLLayerDef,
    log?: IGwenLogger,
    readonly stretch: Readonly<Stretch> = NONE,
  ) {
    this.layerName = layerName;
    this.def = def;
    this._log = log;

    this.element = document.createElement("div");
    this.element.setAttribute("data-gwen-layer", `renderer:html:${layerName}`);

    if (def.coordinate === "world") {
      this.element.style.position = "absolute";
      this.element.style.overflow = "hidden";

      const inner = document.createElement("div");
      inner.style.position = "absolute";
      inner.style.transformOrigin = "0 0";
      this.element.appendChild(inner);
      this._inner = inner;
    } else {
      this._inner = this.element;
    }

    this.view = Object.freeze({
      name: layerName,
      coordinate: def.coordinate === "world" ? "world" : "screen",
      viewportId: def.viewportId,
      element: this.element,
    });
  }

  /**
   * Allocate the container div of the slot `id`: the key, and the owner of the slot when it has one.
   * Returns the existing container if already allocated. `key` is what the page and the logs show.
   * For world layers, slots are children of the inner camera-transform div.
   *
   * While the layer is suspended (viewport removed), returns a detached dummy div
   * so that handle operations become no-ops — slots are not recreated in the DOM.
   * A warning is logged when a handle operates on a suspended layer, as the entity
   * will need to remount its content when the viewport returns.
   */
  allocate(id: string, key = id, scene?: GwenSceneName): HTMLDivElement {
    if (this._suspended) {
      if (!this._warnedSuspendedKeys.has(id)) {
        this._warnedSuspendedKeys.add(id);
        this._log?.warn(
          "slot operation on suspended layer — changes are discarded until the viewport returns",
          { layer: this.layerName, key },
        );
      }
      return (this._dummySlot ??= document.createElement("div"));
    }
    const known = this._slots.get(id);
    if (known !== undefined) return known;

    const container = document.createElement("div");
    container.setAttribute("data-gwen-slot", key);
    container.style.position = "absolute";
    // A followed slot turns and scales about the place of its actor, not about the centre of its content.
    container.style.transformOrigin = "0 0";
    this.unplace(container, scene);
    this._inner.appendChild(container);
    this._slots.set(id, container);
    return container;
  }

  /**
   * Release a slot and remove its container from the DOM. Returns the container.
   * Safe to call with an unknown id.
   */
  release(id: string): HTMLDivElement | undefined {
    const container = this._slots.get(id);
    if (!container) return undefined;
    container.remove();
    this._slots.delete(id);
    this._unplaced.delete(container);
    this._held.delete(container);
    return container;
  }

  /**
   * Forget the slot `id` and leave its container in the page. `undefined`, and nothing changes,
   * unless this is a world layer that shows the slot.
   */
  detach(id: string): HTMLDivElement | undefined {
    const slot = this._slots.get(id);
    if (!slot || !this.shows(slot)) return undefined;
    this._slots.delete(id);
    return slot;
  }

  /** This is a world layer, and a picture has shown `slot`, or could have (`setVisible` aside). */
  shows(slot: HTMLDivElement): boolean {
    return this._inner !== this.element && !this._unplaced.has(slot) && !this._held.has(slot);
  }

  /** In a world layer, hide `slot` until the camera transform of the next picture. */
  unplace(slot: HTMLDivElement, scene?: GwenSceneName): void {
    if (this._inner === this.element) return;
    slot.style.visibility = "hidden";
    this._unplaced.set(slot, scene);
  }

  /** Remember that `slot` has a place, written by a pose or by the game. */
  setPlace(slot: HTMLDivElement, byPose: boolean): void {
    this._places.set(slot, byPose);
  }

  /** `undefined` while `slot` has no place, else whether the last one came from a pose. */
  placeOf(slot: HTMLDivElement): boolean | undefined {
    return this._places.get(slot);
  }

  /** Hide `slot` (`visibility`, so the layout and `setVisible` are untouched) until `unhold`. */
  hold(slot: HTMLDivElement): void {
    slot.style.visibility = "hidden";
    this._held.add(slot);
  }

  /** Show a slot held by `hold`, unless it still waits for the first camera transform. */
  unhold(slot: HTMLDivElement): void {
    this._held.delete(slot);
    if (!this._unplaced.has(slot)) slot.style.visibility = "";
  }

  /**
   * Release all active slots and remove their containers from the DOM.
   * Called when the bound viewport is removed — entities must remount when
   * the viewport is re-added.
   */
  clearSlots(): void {
    const count = this._slots.size;
    this._log?.debug("clearing all slots", { layer: this.layerName, count });
    for (const id of Array.from(this._slots.keys())) {
      this.release(id);
    }
  }

  /** Show or hide an individual slot's container. */
  setVisible(id: string, visible: boolean): void {
    const container = this._slots.get(id);
    if (!container) return;
    container.style.display = visible ? "" : "none";
  }

  /**
   * Show or hide the entire layer element and toggle the suspension flag.
   * Called by the plugin on `viewport:remove` (hide) and `viewport:add` (show).
   * Distinct from `setVisible(id)`, which acts on a single slot.
   *
   * When hidden, `allocate()` returns a detached dummy slot so that any handle
   * operations (mount, syncWorldPosition…) during suspension are safe no-ops.
   * On the next `viewport:add`, entities must remount their content.
   *
   * @param visible - `true` to show and resume, `false` to hide and suspend.
   */
  setLayerVisible(visible: boolean): void {
    this._suspended = !visible;
    if (visible) this._warnedSuspendedKeys.clear();
    this.element.style.display = visible ? "" : "none";
    this._log?.debug(visible ? "layer resumed" : "layer suspended", { layer: this.layerName });
  }

  /**
   * Apply the orthographic camera transform for this layer.
   *
   * Behaviour by layer type:
   * - **World layer**: outer div clipped to `place` + inner div gets
   *   `translate(width/2 − camX·px·zoom, height/2 − camY·py·zoom) scale(zoom)`,
   *   where `px`/`py` are `def.parallax` (read on every call, `1` when unset).
   *   A camera that turns: `translate(width/2, height/2) rotate(−turn) scale(zoom)
   *   translate(−camX·px, −camY·py)`, the same place with the turn about the centre of the viewport.
   *   In a page that stretches the game, `scale(x, y)` comes before it.
   * - **Screen layer + viewportId**: outer div clipped to `place`, no camera transform.
   *   Its content is not stretched: a text keeps its size.
   * - **Screen layer, no viewportId**: no-op — fullscreen via LayerManager.
   *
   * Entity slots using `syncWorldPosition(wx, wy)` need no changes —
   * their `translate(wx, wy)` is in world-unit space and is scaled by
   * the layer transform.
   *
   * @param camX       - Camera world X (center of viewport).
   * @param camY       - Camera world Y (center of viewport).
   * @param zoom       - Pixels per world unit (1 = no zoom, 2 = magnified 2×).
   * @param place      - The viewport in the game. It is read, not kept.
   * @param arriving   - The scene whose new slots stay hidden: the one it replaces is still there.
   * @param turn       - The turn of the camera, in radians.
   */
  applyTransform(
    camX: number,
    camY: number,
    zoom: number,
    place: Readonly<ViewportPlace>,
    arriving?: GwenSceneName,
    turn = 0,
  ): void {
    if (this.def.coordinate === "world") {
      this._clip(place);

      const x = camX * (this.def.parallax?.x ?? 1);
      const y = camY * (this.def.parallax?.y ?? 1);
      const [midX, midY] = [place.width / 2, place.height / 2];
      this._inner.style.transform =
        this.stretch.css +
        (turn === 0
          ? `translate(${midX - x * zoom}px, ${midY - y * zoom}px) scale(${zoom})`
          : `translate(${midX}px, ${midY}px) ${turnOf(-turn)} scale(${zoom}) translate(${-x}px, ${-y}px)`);
      this.x = camX;
      this.y = camY;
      this.zoom = zoom;
      if (turn !== this.turn) {
        this.turn = turn;
        for (const told of this.turning) told();
      }
      for (const [slot, scene] of this._unplaced) {
        if (arriving !== undefined && scene === arriving) continue;
        this._unplaced.delete(slot);
        if (!this._held.has(slot)) slot.style.visibility = "";
      }
      return;
    }

    // Screen layer with viewportId: clip to viewport region, no camera transform.
    if (this.def.viewportId !== undefined) {
      // position + overflow are set here rather than in the constructor because
      // they only apply when viewportId is present at the HTMLLayerDef level —
      // a screen layer without viewportId stays fullscreen (managed by LayerManager)
      // and must not be clipped or absolutely positioned.
      this.element.style.position = "absolute";
      this.element.style.overflow = "hidden";
      this._clip(place);
      return;
    }

    // Screen layer without viewportId: fullscreen via LayerManager — no-op.
  }

  private _clip({ x, y, width, height }: Readonly<ViewportPlace>): void {
    const { style } = this.element;
    const stretch = this.stretch;
    // Reset right/bottom so inset:0 from LayerManager does not fight width/height.
    style.right = "auto";
    style.bottom = "auto";
    style.left = `${x * stretch.x}px`;
    style.top = `${y * stretch.y}px`;
    style.width = `${width * stretch.x}px`;
    style.height = `${height * stretch.y}px`;
  }

  /** A new world slot waits for the camera transform to be shown. */
  get hidesNew(): boolean {
    return this._unplaced.size > 0;
  }

  /** Number of currently allocated slots. */
  get activeCount(): number {
    return this._slots.size;
  }
}
