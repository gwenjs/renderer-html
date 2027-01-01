/**
 * @file HTMLRenderer — RendererService factory for HTML/CSS rendering.
 *
 * Built with defineRendererService. The extension adds:
 * - `allocateHandle`          — returns an HTMLRendererHandle for a given layer and slot key
 * - `syncFollowers`           — places the handles that follow an entity (called in engine:render)
 * - `layerView`, `layerNames` — read-only views of the layers (read by `renderer-html:extension`)
 * - `applyViewportTransforms` — applies the orthographic CSS transform to all layers
 *   whose resolved viewport matches the given id (called by the plugin in the engine:render hook)
 * - `clearViewportLayers`     — clears slots and hides layers bound to a viewport
 *   (called on viewport:remove)
 * - `showViewportLayers`      — shows layers bound to a viewport (called on viewport:add)
 * - `instantiateTemplates`    — creates template-defined layers for a new viewport
 * - `destroyTemplateLayers`   — removes template layers when their viewport is removed
 */

import {
  defineRendererService,
  UnknownLayerError,
  type LayerDef,
  type RendererMountContext,
} from "@gwenjs/renderer-core";
import type { ContentAdapterHost } from "./content-adapters.js";
import type { HtmlLayerView } from "./extension.js";
import { HTMLLayer } from "./html-layer.js";
import type { HTMLLayerDef, HTMLLayerTemplate, ViewportPlace } from "./html-layer.js";
import { LeavingSlots } from "./leaving-slots.js";
import { StretchWatch } from "./stretch.js";
import {
  HTMLHandleImpl,
  type FrameworkRenderFn,
  type HandleFollowing,
  type HTMLRendererHandle,
} from "./html-handle.js";
import type {
  HookBusBase,
  IGwenLogger,
  TransformReader2D,
  TransformSample2D,
  ViewportRegion,
} from "@gwenjs/schema";

export interface HTMLRendererOptions {
  /**
   * Named layers this renderer manages, at least one. The plugin declares `main`, at order 1, when
   * the option is left out.
   * Use `HTMLLayerDef` (instead of `LayerDef`) to bind a layer to a specific viewport
   * via the optional `viewportId` field.
   */
  layers: Record<string, HTMLLayerDef>;
  /**
   * Layer templates instantiated for each viewport added at runtime.
   * The key pattern supports `{id}` as a placeholder for the viewport ID.
   * `viewportId` is injected automatically — do not set it in the template.
   *
   * @example
   * ```ts
   * layerTemplates: {
   *   'world_{id}': { order: 10, coordinate: 'world' },
   *   'hud_{id}':   { order: 100 },
   * }
   * // viewport 'p1' added → creates 'world_p1' and 'hud_p1'
   * ```
   */
  layerTemplates?: Record<string, HTMLLayerTemplate>;
  /**
   * Optional framework render function (e.g. a React adapter).
   * When provided, unknown-type content passed to handle.mount() is rendered
   * via this function.
   */
  renderFn?: FrameworkRenderFn;
  /**
   * Plugin-level fallback viewport ID for layers that do not declare their own
   * `viewportId`. Defaults to the first viewport registered with ViewportManager.
   * With it, the looks of `#gwen/visual` are in this viewport only. Without it, they are in all of them.
   */
  viewportId?: string;
  /**
   * Default of the scene option `freezeCoveredUi` (a modal overlay freezes the animations of the
   * HTML UI it covers). A scene that sets it wins. Default: `false`.
   */
  freezeCoveredUi?: boolean;
  /**
   * The `transform:2d` reader of the engine, set by the plugin. `HTMLRendererHandle.follow` reads
   * poses through it. Optional: a service built without an engine has none, and `follow` throws.
   */
  transforms?: TransformReader2D;
  /**
   * Writes where a viewport is in the game, in CSS pixels, set by the plugin: the pixels that GWEN
   * gives to every renderer. `false`, or a service built without an engine: the region of the
   * viewport times the size of the game.
   */
  placeViewport?: (viewportId: string, out: ViewportPlace) => boolean;
  /** Called when the page stretches the game another way, before it is painted. Set by the plugin. */
  onStretch?: () => void;
  /**
   * The content adapters of the engine, set by the plugin: handles try them on content that is
   * neither a string nor an element, before `renderFn`. Optional: a service built without an
   * engine has none.
   */
  contentAdapters?: ContentAdapterHost;
  /**
   * Child logger from `engine.logger.child('@gwenjs/renderer-html')`.
   * Optional — when omitted, diagnostic output is suppressed (e.g. in unit tests).
   */
  log?: IGwenLogger;
}

/** What `./visual` and `./hud` do with the layers of a renderer. @internal */
export interface LayerKeeper {
  /** By name. */
  readonly layers: ReadonlyMap<string, HTMLLayer>;
  add(name: string, def: HTMLLayerDef): HTMLLayer;
  remove(name: string): void;
  /** The `viewportId` of the options. */
  readonly only: string | undefined;
  /** The viewport of a layer that names none. `undefined` before any viewport has been seen. */
  first(): string | undefined;
  /** What the backdrops do when the renderer ends. */
  stop?: () => void;
}
/**
 * For `./visual` and `./hud`, by the `layers` record of the service: its layers, and the
 * hooks of the plugin, which go away with it. Not members: a service written by hand still fits.
 * @internal
 */
export const layerKeepers = new WeakMap<object, LayerKeeper>();
/** @internal */
export const pluginHooks = new WeakMap<object, HookBusBase>();
/** For the plugin, by the same record: the slots that wait for the next picture. @internal */
export const leavingSlots = new WeakMap<object, LeavingSlots>();

export const HTMLRenderer = defineRendererService<
  HTMLRendererOptions,
  {
    /**
     * Return an HTMLRendererHandle for the given layer and slot key.
     * Throws `UnknownLayerError` for undeclared layers.
     */
    allocateHandle(layerName: string, slotKey: string): HTMLRendererHandle;
    /**
     * Place every handle that follows an entity at its render pose, when the pose changed.
     * Called by the plugin on every `engine:render`. A no-op while no handle follows.
     */
    syncFollowers(): void;
    /** The read-only view of the layer `name`, or `undefined` when there is no such layer. */
    layerView(name: string): HtmlLayerView | undefined;
    /** The static layers as declared, then the added ones (templates, `gwen:visual`, `gwen:hud`). */
    layerNames(): readonly string[];
    /**
     * Apply the orthographic camera transform to all layers whose resolved
     * viewport matches `viewportId`. Called by the plugin in the engine:render hook for each
     * active viewport.
     *
     * Viewport resolution per layer (decreasing priority):
     * 1. `layer.def.viewportId` — explicit binding
     * 2. `opts.viewportId`      — plugin-level fallback
     * 3. First viewport ID seen by any service method — global fallback
     *
     * @param viewportId - ID of the viewport being rendered.
     * @param camX       - Camera world X (viewport centre).
     * @param camY       - Camera world Y (viewport centre).
     * @param zoom       - Pixels per world unit (1 = no zoom, 2 = magnified 2×).
     * @param region     - Normalised viewport region [0–1].
     * @param turn       - The turn of the camera, in radians. 0 by default.
     */
    applyViewportTransforms(
      viewportId: string,
      camX: number,
      camY: number,
      zoom: number,
      region: ViewportRegion,
      turn?: number,
    ): void;
    /**
     * Clear all slots and hide all layers whose resolved viewport matches
     * `viewportId`. Called on `viewport:remove`.
     * Entities must remount when the viewport is re-added.
     *
     * @param viewportId - ID of the viewport being removed.
     */
    clearViewportLayers(viewportId: string): void;
    /**
     * Show all layers whose resolved viewport matches `viewportId`.
     * Called on `viewport:add` to restore layers that were hidden by a
     * previous `viewport:remove`.
     *
     * @param viewportId - ID of the viewport being added.
     */
    showViewportLayers(viewportId: string): void;
    /**
     * Create a layer for every template in `opts.layerTemplates`, replacing
     * `{id}` in the key with `viewportId`. The new layers are appended to the
     * root container and registered in the internal layer map.
     * Called on `viewport:add` and during the `engine:init` bootstrap for
     * static viewports.
     *
     * @param viewportId - ID of the viewport being added.
     * @param region     - Normalised viewport region [0–1] for initial clipping.
     * @returns The views of the layers it created: empty when there is no template or the
     * viewport already has its layers.
     */
    instantiateTemplates(viewportId: string, region: ViewportRegion): readonly HtmlLayerView[];
    /**
     * Remove all template-created layers for the given viewport from the DOM
     * and the internal layer map. Called on `viewport:remove`.
     *
     * @param viewportId - ID of the viewport being removed.
     * @returns The names of the layers it removed.
     */
    destroyTemplateLayers(viewportId: string): readonly string[];
  }
>((opts) => {
  const htmlLayers = new Map<string, HTMLLayer>();
  const stretch = new StretchWatch();
  /**
   * Live layer-def registry shared with defineRendererService.
   * We keep it as a mutable object so that dynamically instantiated template
   * layers (added by `instantiateTemplates`) are visible to `getLayerElement`.
   */
  const layerRegistry: Record<string, LayerDef> = {};
  for (const [name, declared] of Object.entries(opts.layers)) {
    // One copy per service, shared by the registry and the HTMLLayer: `setParallax`
    // writes into it and must reach this layer only, never another engine's.
    const def: HTMLLayerDef = { ...declared };
    layerRegistry[name] = def;
    htmlLayers.set(name, new HTMLLayer(name, def, opts.log, stretch.now));
  }

  const leaving = new LeavingSlots(htmlLayers, opts.contentAdapters?.errors);
  leavingSlots.set(layerRegistry, leaving);
  const following: HandleFollowing = {
    reader: opts.transforms,
    followers: new Set(),
    leaving,
  };
  /** One sample for every followed handle of this renderer: `read` fills it, nothing is allocated. */
  const sample: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };

  let containerW = 0;
  let containerH = 0;
  /** One place for every viewport: `placeOf` fills it, nothing is allocated for a picture. */
  const place: ViewportPlace = { x: 0, y: 0, width: 0, height: 0 };
  function placeOf(viewportId: string, region: ViewportRegion): ViewportPlace {
    if (opts.placeViewport?.(viewportId, place)) return place;
    place.x = region.x * containerW;
    place.y = region.y * containerH;
    place.width = region.width * containerW;
    place.height = region.height * containerH;
    return place;
  }
  let _container: HTMLElement | undefined;
  /** First viewport ID seen by any service method — used as global fallback for layers with no explicit binding. */
  let _firstViewportId: string | undefined;
  /** The template layers, grouped by the viewport ID that created them. */
  const _templateLayersByViewport = new Map<string, readonly HtmlLayerView[]>();

  /**
   * Resolve which viewport a layer is bound to using the three-level priority chain:
   * 1. `layer.def.viewportId`  — explicit per-layer binding
   * 2. `opts.viewportId`       — plugin-level fallback
   * 3. `_firstViewportId`      — first viewport seen by any service method
   *
   * Returns `undefined` only before any viewport has been seen.
   */
  function resolveViewport(layer: HTMLLayer): string | undefined {
    return layer.def.viewportId ?? opts.viewportId ?? _firstViewportId;
  }

  /**
   * Record the first-seen viewport ID and emit a one-time diagnostic when the
   * global fallback is activated (i.e. neither explicit nor plugin-level binding
   * is set for at least one layer).
   */
  function trackFirstViewport(viewportId: string): void {
    if (_firstViewportId) return;
    _firstViewportId = viewportId;
    // Only warn when the fallback would actually be used — i.e. when some layer
    // has no explicit viewportId and no plugin-level opts.viewportId is set.
    if (!opts.viewportId) {
      const hasUnboundLayer = Array.from(htmlLayers.values()).some(
        (l) => l.def.viewportId === undefined,
      );
      if (hasUnboundLayer) {
        opts.log?.debug(
          "no explicit viewportId set — using first-seen viewport as fallback for unbound layers",
          {
            viewportId,
            tip: "Set opts.viewportId or layer.def.viewportId to opt out of this fallback",
          },
        );
      }
    }
  }

  /** The layer `layerName`. After `unmount` there is none, so each name is unknown. */
  function layerOf(layerName: string): HTMLLayer {
    const layer = htmlLayers.get(layerName);
    if (!layer) {
      opts.log?.error("unknown layer requested", { layerName });
      throw new UnknownLayerError(layerName, "renderer:html");
    }
    return layer;
  }

  /** Add the layer `name` to the running renderer and put its element in the page. */
  function addLayer(name: string, def: HTMLLayerDef): HTMLLayer {
    const layer = new HTMLLayer(name, def, opts.log, stretch.now);
    // Mirror the styling LayerManager applies to static layers:
    // z-index from order and pointer-events none on screen layers.
    layer.element.style.zIndex = String(def.order);
    if (def.coordinate !== "world") layer.element.style.pointerEvents = "none";
    _container?.appendChild(layer.element);
    htmlLayers.set(name, layer);
    layerRegistry[name] = def;
    return layer;
  }
  function removeLayer(name: string): void {
    htmlLayers.get(name)?.element.remove();
    htmlLayers.delete(name);
    delete layerRegistry[name];
  }
  const keeper: LayerKeeper = {
    layers: htmlLayers,
    add: addLayer,
    remove: removeLayer,
    only: opts.viewportId,
    first: () => opts.viewportId ?? _firstViewportId,
  };
  layerKeepers.set(layerRegistry, keeper);

  return {
    name: "renderer:html",
    layers: layerRegistry,
    createElement: (layerName: string) => layerOf(layerName).element,
    mount: (ctx: RendererMountContext) => {
      _container = ctx.container;
      stretch.watch(ctx.container, opts.onStretch);
    },
    unmount: () => {
      stretch.stop();
      leaving.drop();
      keeper.stop?.();
      for (const layer of htmlLayers.values()) layer.element.remove();
      htmlLayers.clear();
      _templateLayersByViewport.clear();
      _container = undefined;
    },
    resize: (w, h) => {
      containerW = w;
      containerH = h;
      stretch.resize(w, h);
    },
    flush: ({ reportFrameTime, reportLayer }) => {
      for (const [name, layer] of htmlLayers.entries())
        reportLayer(name, { domNodes: layer.activeCount });
      reportFrameTime(0);
    },
    extension: {
      allocateHandle(layerName: string, slotKey: string): HTMLRendererHandle {
        const layer = layerOf(layerName);
        opts.log?.debug("handle allocated", { layerName, slotKey });
        return new HTMLHandleImpl(
          layer,
          slotKey,
          opts.renderFn,
          opts.log,
          following,
          opts.contentAdapters,
        );
      },

      layerView(name: string): HtmlLayerView | undefined {
        return htmlLayers.get(name)?.view;
      },

      layerNames(): readonly string[] {
        return Array.from(htmlLayers.keys());
      },

      syncFollowers(): void {
        for (const handle of following.followers) handle.syncPose(sample);
      },

      applyViewportTransforms(
        viewportId: string,
        camX: number,
        camY: number,
        zoom: number,
        region: ViewportRegion,
        turn?: number,
      ): void {
        trackFirstViewport(viewportId);
        placeOf(viewportId, region);
        for (const layer of htmlLayers.values()) {
          if (resolveViewport(layer) !== viewportId) continue;
          layer.applyTransform(camX, camY, zoom, place, leaving.arriving, turn);
        }
      },

      clearViewportLayers(viewportId: string): void {
        trackFirstViewport(viewportId);
        for (const layer of htmlLayers.values()) {
          if (resolveViewport(layer) !== viewportId) continue;
          opts.log?.debug("clearing viewport layer", { layerName: layer.layerName, viewportId });
          layer.clearSlots();
          leaving.drop(layer);
          layer.setLayerVisible(false);
        }
      },

      showViewportLayers(viewportId: string): void {
        trackFirstViewport(viewportId);
        for (const layer of htmlLayers.values()) {
          if (resolveViewport(layer) !== viewportId) continue;
          opts.log?.debug("showing viewport layer", { layerName: layer.layerName, viewportId });
          layer.setLayerVisible(true);
        }
      },

      instantiateTemplates(viewportId: string, region: ViewportRegion): readonly HtmlLayerView[] {
        if (!opts.layerTemplates) return [];
        if (_templateLayersByViewport.has(viewportId)) return []; // already instantiated for this viewport
        const views: HtmlLayerView[] = [];
        for (const [pattern, def] of Object.entries(opts.layerTemplates)) {
          const name = pattern.replace("{id}", viewportId);
          const layer = addLayer(name, { ...def, viewportId });
          views.push(layer.view);
          opts.log?.debug("template layer instantiated", { name, viewportId });
          // Apply an initial clip (camera at origin, zoom 1) so the layer is
          // positioned correctly before the first engine:render frame.
          layer.applyTransform(0, 0, 1, placeOf(viewportId, region));
        }
        _templateLayersByViewport.set(viewportId, views);
        return views;
      },

      destroyTemplateLayers(viewportId: string): readonly string[] {
        const removed: string[] = [];
        for (const { name } of _templateLayersByViewport.get(viewportId) ?? []) {
          removeLayer(name);
          removed.push(name);
          opts.log?.debug("template layer destroyed", { name, viewportId });
        }
        _templateLayersByViewport.delete(viewportId);
        return removed;
      },
    },
  };
});

export type HTMLRendererService = ReturnType<typeof HTMLRenderer>;
