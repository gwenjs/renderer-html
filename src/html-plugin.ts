/**
 * @file GwenPlugin for the HTML renderer.
 *
 * Registers the HTMLRenderer service with the engine, registers it on the shared
 * `layerManager` of the render host (`gwen:viewports`), and flushes it each frame in the
 * `engine:render` hook.
 *
 * Camera integration (optional):
 * `cameraManager` is an optional service: the plugin reads it live (`optionalService`) on
 * every `engine:render` and viewport resize, so a replaced store is followed. World-coordinate
 * layers follow the active camera with an orthographic CSS transform (zoom above 1 magnifies).
 * `engine:render` draws them at `readCameraPose`: place, turn and zoom between the last two fixed steps
 * of the camera, at most one step late. A new camera is drawn at once, and a jump too when a
 * screen service gives the size of the view.
 * A viewport with no active orthographic camera (or no camera store) uses a virtual camera at
 * (0, 0) with zoom 1: world (0, 0) is at the viewport centre. `viewportManager` is required and
 * read once in `setup()`.
 *
 * Following handles:
 * `transform:2d` is required. `HTMLRendererHandle.follow(entity)` tracks the entity through that
 * service, and every `engine:render` places the following handles at their render pose
 * (interpolated between fixed steps, like the camera), before the camera transform is applied.
 * Perspective cameras are not supported for CSS transforms.
 *
 * Multi-viewport:
 * Each layer can declare its own `viewportId` in `HTMLLayerDef` to bind it to a specific
 * viewport. Layers without `viewportId` fall back to `opts.viewportId` (plugin-level),
 * then to the first active viewport (global fallback).
 * The plugin iterates all active viewports each frame and calls `applyViewportTransforms`
 * for each. Static viewports registered by the render host are bootstrapped in `engine:init`.
 * A layer takes the pixels that GWEN gives to its viewport (`writeViewportRect`, with the optional
 * `screenService`), so it ends where the canvas of another renderer ends. In a page that stretches the
 * game to its element, it is stretched like this canvas (`stretch.ts`).
 * Dynamic viewports added via `useViewportManager()` are handled by the
 * `viewport:add`, `viewport:resize`, and `viewport:remove` hooks.
 */

import { useEngine } from "#gwen/core";
import { featureDisabled } from "@gwenjs/kit";
import { createExtensionRegistry, definePlugin, optionalService } from "@gwenjs/kit/plugin";
import { readCameraPose, writeViewportRect } from "@gwenjs/renderer-core";
import type { LayerHost, ViewportRegion } from "@gwenjs/schema";
import "./augment.js";
import { CONTENT_ADAPTERS } from "./content-adapters.js";
import { createFreezer } from "./freeze.js";
import { RENDERER_HTML_EXTENSION_API, RENDERER_HTML_PLUGIN_NAME } from "./extension.js";
import type { HtmlContentAdapter } from "./extension.js";
import { validateRendererHtmlOptions } from "./options.js";
import { HTMLRenderer, leavingSlots, pluginHooks } from "./html-renderer-service.js";
import type { HTMLRendererOptions } from "./html-renderer-service.js";

/** Options of {@link HTMLRendererPlugin}. The DOM root is the one of the render host. */
export interface HTMLRendererPluginOptions extends Omit<
  HTMLRendererOptions,
  "placeViewport" | "onStretch"
> {}

/**
 * The serializable part of the options: the argument of `rendererHtml({ ... })` in `gwen.config.ts`.
 * An interface: the declarations of a kit that returns a call name it, and not what it is made of.
 */
export interface RendererHtmlModuleOptions extends Partial<
  Pick<HTMLRendererPluginOptions, "layers" | "layerTemplates" | "viewportId" | "freezeCoveredUi">
> {}

const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;
/** Module flag of `htmlFreezeCovered`, declared in `module.ts`: no define means on. */
declare const __GWEN_HTML_FREEZE_COVERED__: boolean | undefined;
const FREEZE =
  typeof __GWEN_HTML_FREEZE_COVERED__ !== "undefined" ? __GWEN_HTML_FREEZE_COVERED__ : true;

/** Over the scene of a canvas renderer, at order 0 by default: a canvas layer cannot share its order. */
const DEFAULTS: HTMLRendererPluginOptions = { layers: { main: { order: 1 } } };

export const HTMLRendererPlugin = definePlugin(
  {
    provides: ["renderer:html", "renderer-html:extension"],
    extensionApi: RENDERER_HTML_EXTENSION_API,
    options: { defaults: DEFAULTS, validate: validateRendererHtmlOptions },
  },
  (opts: HTMLRendererPluginOptions) => {
    let service: ReturnType<typeof HTMLRenderer>;
    let host: LayerHost | undefined;
    let freezer: ReturnType<typeof createFreezer> | undefined;

    return {
      name: RENDERER_HTML_PLUGIN_NAME,
      requires: {
        services: ["layerManager", "viewportManager", "transform:2d"],
        optional: ["cameraManager", "screenService"],
      },

      setup(engine) {
        const log = engine.logger.child("@gwenjs/renderer-html");
        // The engine as the plugin sees it from `setup`: it holds `errors`, `frameCount` and `callHook`.
        const full = useEngine("HTMLRendererPlugin");
        // Read live, like the cameras: without a measured page, a layer takes the region of its viewport.
        const screens = optionalService(useEngine(), "screenService");
        const adapters = createExtensionRegistry<HtmlContentAdapter>({ name: CONTENT_ADAPTERS });
        service = HTMLRenderer({
          layers: opts.layers,
          layerTemplates: opts.layerTemplates,
          renderFn: opts.renderFn,
          viewportId: opts.viewportId,
          transforms: engine.inject("transform:2d"),
          placeViewport(id, out) {
            const info = screens.current?.getOrCreateInfo(id);
            if (info === undefined) return false;
            writeViewportRect(engine, id, out);
            // A screen service that did not measure the page yet gives nothing.
            if (!(info.dpr > 0 && out.width > 0 && out.height > 0)) return false;
            out.x /= info.dpr;
            out.y /= info.dpr;
            out.width /= info.dpr;
            out.height /= info.dpr;
            return true;
          },
          // Between two pictures of the game: the page is about to paint the layers.
          onStretch: () => applyViewports(),
          contentAdapters: { registry: adapters, errors: full.errors },
          log,
        });

        pluginHooks.set(service.layers, engine.hooks);
        const leaving = leavingSlots.get(service.layers);
        engine.hooks.hook("scene:preload", (event) => leaving?.loads(event));
        const navigating = (): boolean =>
          full.state !== "stopping" && full.time.simulationHoldReasons.includes("navigation");
        if (leaving !== undefined) leaving.navigating = navigating;
        engine.hooks.hook("scene:transition:leave", ({ from, to }) => {
          // Too late behind a slow listener: the engine cut the transition, and `to` is in.
          if (navigating()) leaving?.goes(from, to);
        });
        engine.hooks.hook("scene:beforeLeave", () => {
          if (leaving !== undefined) leaving.open = true;
        });
        engine.hooks.hook("scene:leave", (name) => leaving?.gone(name));
        engine.hooks.hook("scene:sleep", (name) => leaving?.gone(name));
        engine.hooks.hook("scene:enter", () => {
          if (leaving?.entered()) place();
        });
        /** A gate refused the navigation, and no hook tells it: its hold is over. */
        const forgetRefused = (): void => {
          if (leaving?.open && !navigating()) leaving.open = false;
        };
        // The first hook of a frame: the framework content of a scene that ended is cleaned before
        // any update could reach it. Its slot goes at the render.
        engine.hooks.hook("engine:tick", () => {
          forgetRefused();
          leaving?.clean();
        });
        engine.provide("renderer:html", service);
        engine.provide("renderer-html:extension", {
          extensionApi: RENDERER_HTML_EXTENSION_API,
          get registrations() {
            return adapters.size;
          },
          layer: (name) => service.layerView(name),
          layerNames: () => service.layerNames(),
          allocateHandle: (layer, slotKey) => service.allocateHandle(layer, slotKey),
          contentAdapters: adapters,
        });

        if (FREEZE) {
          const live = createFreezer(
            service,
            (layer) => service.layerView(layer)?.element,
            opts.freezeCoveredUi === true,
          );
          freezer = live;
          engine.hooks.hook("scene:stack", (_stack, entries) => live.apply(entries));
        } else if (DEV) {
          engine.hooks.hook("scene:stack", (_stack, entries) => {
            if (!entries.some((entry) => entry.options.freezeCoveredUi ?? opts.freezeCoveredUi))
              return;
            const what = "defineScene({ freezeCoveredUi })";
            const error = featureDisabled("RENDERER_HTML", "htmlFreezeCovered", what);
            const { code, message } = error;
            full.errors.emit({ level: "error", code, message, error });
          });
        }

        const viewportManager = engine.inject("viewportManager");
        // Optional camera integration, read live: `current` is undefined without a camera store.
        const cameras = optionalService(useEngine(), "cameraManager");

        // One rule for every path (bootstrap, add, resize, render): the active orthographic camera
        // of the viewport, else a virtual camera at (0, 0) with zoom 1, so world (0, 0) sits at the
        // viewport centre. Only an orthographic projection can be written as a CSS transform.
        const applyViewport = (id: string, region: ViewportRegion): void => {
          const camState = cameras.current?.get(id);
          if (camState?.active && camState.projection.type === "orthographic") {
            const [x, y, , , , turn, zoom] = readCameraPose(full, camState);
            service.applyViewportTransforms(id, x, y, zoom, region, turn);
          } else {
            service.applyViewportTransforms(id, 0, 0, 1, region);
          }
        };

        const applyViewports = (): void => {
          // The next render places the new slots, takes the old ones away and applies the regions.
          if (leaving?.waiting) return;
          for (const [id, { region }] of viewportManager.getAll()) applyViewport(id, region);
        };

        /** Following handles, then the cameras: a handle moves with or without a camera. */
        const place = (): void => {
          service.syncFollowers();
          for (const [id, { region }] of viewportManager.getAll()) applyViewport(id, region);
        };

        // After all that `onStretch` needs: a renderer that comes late is told of a size at once.
        host = engine.inject("layerManager");
        host.register(service);

        engine.hooks.hook("engine:init", () => {
          if (cameras.current) {
            log.debug("camera integration active — world-space layers will track the camera");
          } else {
            log.debug(
              "camera integration not available — install a camera provider to enable world-space transforms",
            );
          }

          // Bootstrap static viewports registered by the render host.
          // These emit viewport:add before engine:init runs, so we enumerate
          // them explicitly here rather than relying on the hook.
          for (const [id, vpCtx] of viewportManager.getAll()) {
            log.debug("bootstrapping static viewport", { id });
            for (const layer of service.instantiateTemplates(id, vpCtx.region)) {
              full.hooks.callHook("renderer-html:layer-added", layer);
            }
            applyViewport(id, vpCtx.region);
          }

          // Viewport hooks are registered here (inside engine:init) rather than in setup()
          // to guarantee that the static viewports are bootstrapped before any viewport
          // hook callback can fire.
          // React to viewports added dynamically at runtime via useViewportManager().
          engine.hooks.hook("viewport:add", ({ id, region }) => {
            log.debug("viewport:add", { id });
            // Restore visibility of static layers that were hidden by a prior
            // viewport:remove for this same id.
            service.showViewportLayers(id);
            // Create template layers for the new viewport.
            for (const layer of service.instantiateTemplates(id, region)) {
              full.hooks.callHook("renderer-html:layer-added", layer);
            }
            // World layers of the new viewport start centred, or on its camera.
            applyViewport(id, region);
          });

          engine.hooks.hook("viewport:resize", ({ id, region }) => {
            log.debug("viewport:resize", { id });
            // The next render places the new slots, takes the old ones away and applies the region.
            if (leaving?.waiting) return;
            // Re-apply transforms immediately so clip regions update without
            // waiting for the next engine:render frame.
            applyViewport(id, region);
          });

          engine.hooks.hook("viewport:remove", ({ id }) => {
            log.debug("viewport:remove", { id });
            service.clearViewportLayers(id);
            for (const name of service.destroyTemplateLayers(id)) {
              full.hooks.callHook("renderer-html:layer-removed", name);
            }
          });
        });

        engine.hooks.hook("engine:render", () => {
          forgetRefused(); // a picture with no step has no `engine:tick`
          service.flush();
          place();
          leaving?.swap();

          // After the flush and the camera transforms: extensions see the frame as drawn.
          // Not awaited, like every emit of this plugin.
          full.hooks.callHook("renderer-html:frame", { frameCount: full.frameCount });
        });
      },

      teardown() {
        freezer?.release();
        host?.unregister("renderer:html");
        host = undefined;
      },
    };
  },
);
