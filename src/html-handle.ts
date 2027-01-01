/**
 * @file HTMLHandle implementation.
 *
 * HTMLHandleImpl wraps one entity's slot inside an HTMLLayer. Game code
 * interacts with the HTMLHandle interface — the slot key and layer reference
 * are internal details.
 *
 * JSX support: when content is not a string and not an HTMLElement, the handle
 * calls the optional renderFn (e.g. a React adapter). If no renderFn is
 * provided, the content is coerced to a string and set as innerHTML.
 */

import { CoreErrorCodes, GwenError } from "@gwenjs/schema";
import type {
  EntityId,
  GwenSceneName,
  IGwenLogger,
  TransformReader2D,
  TransformRef2D,
  TransformSample2D,
} from "@gwenjs/schema";
import type { HTMLHandle } from "@gwenjs/renderer-core";
import { mountWithAdapters, type ContentAdapterHost } from "./content-adapters.js";
import type { HTMLLayer } from "./html-layer.js";
import type { LeavingSlots } from "./leaving-slots.js";
import { blockSlot, type BlockTarget, type SlotBlock } from "./scene-block.js";

/** Scratch sample of `follow`: it asks whether an entity already has a pose. */
const PROBE: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };

const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;
/** The game has an overlay or a `keepAlive` scene: a scope can be covered or asleep. */
const SCOPED =
  (typeof __GWEN_SCENE_STACK__ !== "undefined" ? __GWEN_SCENE_STACK__ : true) ||
  (typeof __GWEN_SCENE_KEEPALIVE__ !== "undefined" ? __GWEN_SCENE_KEEPALIVE__ : true);

/**
 * Handle returned by `useHTML()`: the renderer-core {@link HTMLHandle} plus `follow`.
 * `HTMLHandle` itself is unchanged.
 */
export interface HTMLRendererHandle extends HTMLHandle {
  /**
   * Place, turn and scale this handle at the render pose of `entity` on every `engine:render`, read
   * through the engine's `transform:2d` service. The pose is interpolated between fixed steps, and
   * it is the one in the world: the parents of `entity` count. The handle is written as
   * `translate(x px, y px) rotate(r rad) scale(sx, sy)`, about the place of the entity, and only when
   * the pose or the slot element changed. The last two are left out of a pose with neither.
   *
   * The slot is hidden (`visibility`) from the call until the entity has its first pose, a
   * `syncWorldPosition` gives it a place, or the entity has no 2D transform node. It is hidden
   * too when the last place came from a pose and the new entity has none yet. A place the game
   * wrote stays shown. `setVisible` is not touched.
   *
   * The same while the simulation is held (`engine.time.simulationPaused`): the pose of a new entity
   * comes on the next frame. The slot then stays there until the hold ends, even if the transform
   * moves.
   *
   * `follow(null)`, `follow(otherEntity)` and `unmount()` release the entity. A destroyed entity
   * stops the writes.
   *
   * A manual `syncWorldPosition` on a following handle is overwritten at the next render when it
   * differs from the pose. It writes a place only: the element is straight, at scale 1. `follow` after
   * `unmount()` is accepted: the call creates the slot again.
   *
   * @param entity - The entity to follow, or `null` to stop following.
   * @throws {GwenError} `CORE:TRANSFORM_REF_INVALID` when `entity` is not alive or the engine
   * stopped.
   * @throws {GwenError} the core `PLUGIN_DEPENDENCY_` error when the renderer was built without
   * the `transform:2d` service.
   */
  follow(entity: EntityId | null): void;
}

/**
 * What a handle needs from its renderer to follow an entity: the reader of the engine (absent on
 * a service built without an engine), the set the renderer walks on every `engine:render`, and the
 * slots that wait for the next picture.
 * @internal
 */
export interface HandleFollowing {
  readonly reader: TransformReader2D | undefined;
  readonly followers: Set<HTMLHandleImpl>;
  readonly leaving?: LeavingSlots;
}

/**
 * Mounts arbitrary framework content (JSX, VDOM node…) into a DOM element.
 * Provided by the renderer service when initialised with a UI framework adapter.
 *
 * @returns A cleanup function called on unmount.
 */
export type FrameworkRenderFn = (content: unknown, container: HTMLElement) => () => void;

/** @internal Takes the turn and the scale of a slot, and returns true, or leaves them to the slot. `camera`: the turn of its layer. */
export type Carry = (rotation: number, scaleX: number, scaleY: number, camera: number) => boolean;

/** @internal Concrete HTMLHandle bound to a specific layer slot. */
export class HTMLHandleImpl implements HTMLRendererHandle, BlockTarget {
  readonly _layer: HTMLLayer;
  private readonly _key: string;
  /**
   * The slot of this handle in its layer. `useHTML` adds its owner to the key: a scene that ends
   * empties its own slot, not the one of the next scene. With no owner, one key is one slot.
   * @internal
   */
  _id: string;
  private readonly _renderFn: FrameworkRenderFn | undefined;
  private readonly _log: IGwenLogger | undefined;
  private readonly _following: HandleFollowing | undefined;
  private readonly _adapters: ContentAdapterHost | undefined;
  private _cleanup: (() => void) | undefined;
  /** The tracked entity, `undefined` while the handle follows nothing. */
  private _ref: TransformRef2D | undefined;
  /**
   * The slot and the pose the last write targeted: a write is skipped while both are unchanged.
   * Not private: `carryBy` of `visual.ts` reads them.
   */
  _placedSlot: HTMLElement | undefined;
  _placedX = 0;
  _placedY = 0;
  _placedRotation = 0;
  _placedScaleX = 1;
  _placedScaleY = 1;
  /** @internal Set by `carryBy` of `visual.ts`. No field is emitted: a game without a tint pays nothing. */
  declare _carry: Carry | undefined;
  /** The followed entity and its slot while the slot is hidden until the first pose. */
  private _waitEntity: EntityId | undefined;
  private _waitSlot: HTMLDivElement | undefined;
  /**
   * The scope that called `useHTML` ended: every call is a no-op from then on.
   * `declare`: no field is emitted, a handle that is never released pays nothing.
   * @internal
   */
  declare _dead: true | undefined;
  /** Dev: the `RENDERER_HTML:HANDLE_RELEASED` warning of this handle was logged. */
  declare private _warned: true | undefined;
  /** @internal The state of the owning scope, written on every slot this handle creates. */
  declare _block: SlotBlock;
  /** @internal The slot this handle used last. Written only when a scene can be covered or asleep. */
  declare _live: HTMLDivElement | undefined;
  /** @internal The scene that called `useHTML`: its new world slots wait for the scene it replaces. */
  declare _scene: GwenSceneName | undefined;

  constructor(
    layer: HTMLLayer,
    key: string,
    renderFn?: FrameworkRenderFn,
    log?: IGwenLogger,
    following?: HandleFollowing,
    adapters?: ContentAdapterHost,
  ) {
    this._layer = layer;
    this._key = this._id = key;
    this._renderFn = renderFn;
    this._log = log;
    this._following = following;
    this._adapters = adapters;
  }

  /**
   * Mount content into this entity's slot.
   *
   * Accepts three content types:
   * - **`string`** — inserted as `innerHTML`. Content must be trusted; no
   *   sanitisation is performed. Do not pass untrusted user input here.
   * - **`HTMLElement`** — appended directly. The element is *moved* into the
   *   slot (not cloned); detach it from any existing parent before mounting.
   * - **anything else** — rendered by the first content adapter an extension registered that
   *   accepts it, else forwarded to the `renderFn` adapter (e.g. a JSX element; requires
   *   `renderFn` in `HTMLRendererOptions`). With neither, the value is coerced to a string via
   *   `String()`.
   *
   * Calling `mount()` a second time cleanly unmounts the previous content
   * before mounting the new one.
   *
   * @param content - Content to render into the slot.
   */
  mount(content: unknown): void {
    if (this._dead) return this._released("mount");
    this._cleanup?.();
    this._cleanup = undefined;

    const container = this._slot();
    container.innerHTML = "";

    if (typeof content === "string") {
      this._log?.debug("mount html string", { layer: this._layer.layerName, key: this._key });
      container.innerHTML = content;
    } else if (content instanceof HTMLElement) {
      this._log?.debug("mount element", { layer: this._layer.layerName, key: this._key });
      container.appendChild(content);
    } else {
      const adapted =
        this._adapters === undefined
          ? undefined
          : mountWithAdapters(this._adapters, content, container);
      if (adapted !== undefined) {
        this._log?.debug("mount adapted content", { layer: this._layer.layerName, key: this._key });
        this._cleanup = adapted;
      } else if (this._renderFn) {
        this._log?.debug("mount framework content", {
          layer: this._layer.layerName,
          key: this._key,
        });
        this._cleanup = this._renderFn(content, container);
      } else {
        this._log?.debug("mount coerced string (no renderFn)", {
          layer: this._layer.layerName,
          key: this._key,
        });
        container.innerHTML = String(content);
      }
    }
  }

  /**
   * Update data props on the slot container as `data-prop-*` attributes.
   *
   * **Framework-rendered slots**: when a `renderFn` was provided at init time,
   * this method is intentionally a **no-op**. The framework component receives
   * its own reactive props; attributes cannot drive a VDOM re-render. Pass
   * updated props directly to your component instead.
   *
   * @param props - Key-value pairs written as `data-prop-<key>` attributes.
   */
  update(props: Record<string, unknown>): void {
    if (this._dead) return this._released("update");
    if (this._renderFn) {
      this._log?.debug(
        "update() called on a framework-rendered slot — props are not forwarded; pass them directly to the component",
        { layer: this._layer.layerName, key: this._key },
      );
      return;
    }
    const container = this._slot();
    for (const [key, value] of Object.entries(props)) {
      container.setAttribute(`data-prop-${key}`, String(value));
    }
  }

  setVisible(visible: boolean): void {
    if (this._dead) return this._released("setVisible");
    this._layer.setVisible(this._id, visible);
  }

  syncWorldPosition(x: number, y: number): void {
    if (this._dead) return this._released("syncWorldPosition");
    this._place(this._slot(), x, y, 0, 1, 1, false);
  }

  follow(entity: EntityId | null): void {
    if (this._dead) return this._released("follow");
    const following = this._following;
    const reader = following?.reader;
    if (entity !== null && (following === undefined || reader === undefined)) {
      throw new GwenError(
        CoreErrorCodes.PLUGIN_DEPENDENCY_MISSING,
        "HTMLRendererHandle.follow() needs the transform:2d service, which this renderer was built without",
        { composable: "HTMLRendererHandle.follow" },
      );
    }
    // Track first: a throwing `track` leaves the previous entity followed.
    const next = entity === null || reader === undefined ? undefined : reader.track(entity);
    this._stopFollowing();
    if (next === undefined || following === undefined) return;
    this._ref = next;
    following.followers.add(this);
    // Nothing is drawn at a wrong place before the first pose, whatever the next paint is: a slot
    // with no place, or one that a pose placed and whose new entity has no pose yet, is hidden.
    // A place the game wrote stays shown.
    const slot = this._slot();
    const by = this._layer.placeOf(slot);
    if (
      entity !== null &&
      (by === undefined || (by && reader !== undefined && !reader.read(next, PROBE)))
    ) {
      this._layer.hold(slot);
      this._waitEntity = entity;
      this._waitSlot = slot;
    }
  }

  /**
   * Write the render pose of the followed entity, when it changed. Called by the renderer on
   * every `engine:render`. `sample` is one object reused by the whole renderer.
   * @internal
   */
  syncPose(sample: TransformSample2D): void {
    const reader = this._following?.reader;
    if (reader === undefined || this._ref === undefined) return;
    if (!reader.read(this._ref, sample)) {
      // `has` tells "not yet" (a node, no pose yet or dormant) from "never": show the slot as before.
      if (this._waitEntity !== undefined && !reader.has(this._waitEntity)) this._stopWaiting();
      return;
    }
    const slot = this._slot();
    // A wait ends on a pose, even one equal to the last place: `_place` stops it.
    if (
      this._waitSlot === undefined &&
      this._placedSlot === slot &&
      this._placedX === sample.x &&
      this._placedY === sample.y &&
      this._placedRotation === sample.rotation &&
      this._placedScaleX === sample.scaleX &&
      this._placedScaleY === sample.scaleY
    )
      return;
    this._place(slot, sample.x, sample.y, sample.rotation, sample.scaleX, sample.scaleY, true);
  }

  private _place(
    slot: HTMLDivElement,
    x: number,
    y: number,
    rotation: number,
    scaleX: number,
    scaleY: number,
    byPose: boolean,
  ): void {
    const place = `translate(${x}px, ${y}px)`;
    // Most actors neither turn nor scale: their element gets the short text.
    slot.style.transform =
      this._carry?.(rotation, scaleX, scaleY, this._layer.turn) ||
      (rotation === 0 && scaleX === 1 && scaleY === 1)
        ? place
        : `${place} rotate(${rotation}rad) scale(${scaleX}, ${scaleY})`;
    slot.style.position = "absolute";
    slot.style.top = "0";
    slot.style.left = "0";
    this._layer.setPlace(slot, byPose);
    this._placedSlot = slot;
    this._placedX = x;
    this._placedY = y;
    this._placedRotation = rotation;
    this._placedScaleX = scaleX;
    this._placedScaleY = scaleY;
    if (this._waitSlot !== undefined) this._stopWaiting();
  }

  private _stopWaiting(): void {
    if (this._waitSlot !== undefined) this._layer.unhold(this._waitSlot);
    this._waitEntity = undefined;
    this._waitSlot = undefined;
  }

  private _stopFollowing(): void {
    this._stopWaiting();
    const ref = this._ref;
    if (ref === undefined) return;
    this._following?.reader?.release(ref);
    this._following?.followers.delete(this);
    this._ref = undefined;
  }

  unmount(): void {
    if (this._dead) return;
    this._empty();
  }

  /**
   * The scope that called `useHTML` ended. With its scene, what a world layer shows of the slot
   * stays until the next picture, and so does its content. `entry`: that scope is an `onEnter`.
   * @internal
   */
  _end(entry: boolean): void {
    if (this._following?.leaving?.take(this._layer, this._id, this._cleanup, entry))
      this._cleanup = undefined;
    this._dead = true; // first: the cleanup of a content can throw
    this._empty();
  }

  /** @internal See `BlockTarget`. */
  _doze(asleep: boolean): boolean {
    return !!this._following?.leaving?.doze(this._layer, this._live, asleep);
  }

  private _empty(): void {
    this._log?.debug("unmount", { layer: this._layer.layerName, key: this._key });
    this._stopFollowing();
    const cleanup = this._cleanup;
    this._cleanup = undefined;
    try {
      cleanup?.();
    } finally {
      this._layer.release(this._id)?.replaceChildren();
      if (SCOPED) this._live = undefined;
    }
  }

  /** The slot of this handle, created when missing, in the state of the owning scope. */
  private _slot(): HTMLDivElement {
    const slot = this._layer.allocate(this._id, this._key, this._scene);
    if (SCOPED) {
      this._live = slot;
      if (this._block !== undefined) blockSlot(slot, this._block);
    }
    return slot;
  }

  /** Dev: warn once that this handle outlived its scope. Prod: nothing. */
  private _released(method: string): void {
    if (!DEV || this._warned) return;
    this._warned = true;
    this._log?.warn(
      `[RENDERER_HTML:HANDLE_RELEASED] ${method}() on a useHTML handle whose scene, actor or system ended: nothing is drawn. Call useHTML() again in the new scope.`,
      { layer: this._layer.layerName, key: this._key },
    );
  }
}
