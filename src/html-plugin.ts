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
 * A viewport with no active orthographic camera (or no camera store) uses a virtual camera at
 * (0, 0) with zoom 1: world (0, 0) is at the viewport centre. `viewportManager` is required and
 * read once in `setup()`.
 *
 * Following handles:
 * `transform:2d` is required. `HTMLRendererHandle.follow(entity)` tracks the entity through that
 * service, and every `engine:render` places the following handles at their render pose
 * (interpolated between fixed steps), before the camera transform is applied.
 * Perspective cameras are not supported for CSS transforms.
 *
 * Multi-viewport:
 * Each layer can declare its own `viewportId` in `HTMLLayerDef` to bind it to a specific
 * viewport. Layers without `viewportId` fall back to `opts.viewportId` (plugin-level),
 * then to the first active viewport (global fallback).
 * The plugin iterates all active viewports each frame and calls `applyViewportTransforms`
 * for each. Static viewports registered by the render host are bootstrapped in `engine:init`.
 * Dynamic viewports added via `useViewportManager()` are handled by the
 * `viewport:add`, `viewport:resize`, and `viewport:remove` hooks.
 */

import { useEngine } from "@gwenjs/core";
import { createExtensionRegistry, definePlugin, optionalService } from "@gwenjs/kit/plugin";
import type { LayerHost, ViewportRegion } from "@gwenjs/schema";
import "./augment.js";
import { CONTENT_ADAPTERS } from "./content-adapters.js";
import { RENDERER_HTML_EXTENSION_API, RENDERER_HTML_PLUGIN_NAME } from "./extension.js";
import type { HtmlContentAdapter } from "./extension.js";
import { validateRendererHtmlOptions } from "./options.js";
import { HTMLRenderer } from "./html-renderer-service.js";
import type { HTMLRendererOptions } from "./html-renderer-service.js";

/** Options of {@link HTMLRendererPlugin}. The DOM root is the one of the render host. */
export type HTMLRendererPluginOptions = HTMLRendererOptions;

/** The serializable part of the options: what `gwen.config.ts` can hold under `rendererHtml`. */
export type RendererHtmlModuleOptions = Partial<
  Pick<HTMLRendererPluginOptions, "layers" | "layerTemplates" | "viewportId">
>;

const DEFAULTS: HTMLRendererPluginOptions = { layers: { main: { order: 0 } } };

export const HTMLRendererPlugin = definePlugin(
  {
    provides: ["renderer:html", "renderer-html:extension"],
    extensionApi: RENDERER_HTML_EXTENSION_API,
    options: { defaults: DEFAULTS, validate: validateRendererHtmlOptions },
  },
  (opts: HTMLRendererPluginOptions) => {
    let service: ReturnType<typeof HTMLRenderer>;
    let host: LayerHost | undefined;

    return {
      name: RENDERER_HTML_PLUGIN_NAME,
      requires: {
        services: ["layerManager", "viewportManager", "transform:2d"],
        optional: ["cameraManager"],
      },

      setup(engine) {
        const log = engine.logger.child("@gwenjs/renderer-html");
        // The engine as the plugin sees it from `setup`: it holds `errors`, `frameCount` and `callHook`.
        const full = useEngine("HTMLRendererPlugin");
        const adapters = createExtensionRegistry<HtmlContentAdapter>({ name: CONTENT_ADAPTERS });
        service = HTMLRenderer({
          layers: opts.layers,
          layerTemplates: opts.layerTemplates,
          renderFn: opts.renderFn,
          viewportId: opts.viewportId,
          transforms: engine.inject("transform:2d"),
          contentAdapters: { registry: adapters, errors: full.errors },
          log,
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

        host = engine.inject("layerManager");
        host.register(service);

        const viewportManager = engine.inject("viewportManager");
        // Optional camera integration, read live: `current` is undefined without a camera store.
        const cameras = optionalService(useEngine(), "cameraManager");

        // One rule for every path (bootstrap, add, resize, render): the active orthographic camera
        // of the viewport, else a virtual camera at (0, 0) with zoom 1, so world (0, 0) sits at the
        // viewport centre. Only an orthographic projection can be written as a CSS transform.
        const applyViewport = (id: string, region: ViewportRegion): void => {
          const camState = cameras.current?.get(id);
          if (camState?.active && camState.projection.type === "orthographic") {
            service.applyViewportTransforms(
              id,
              camState.worldTransform.position.x,
              camState.worldTransform.position.y,
              camState.projection.zoom,
              region,
            );
          } else {
            service.applyViewportTransforms(id, 0, 0, 1, region);
          }
        };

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
          // Before the camera transforms: following handles move with or without a camera.
          service.syncFollowers();
          service.flush();

          for (const [vpId, vpCtx] of viewportManager.getAll()) applyViewport(vpId, vpCtx.region);

          // After the flush and the camera transforms: extensions see the frame as drawn.
          // Not awaited, like every emit of this plugin.
          full.hooks.callHook("renderer-html:frame", { frameCount: full.frameCount });
        });
      },

      teardown() {
        host?.unregister("renderer:html");
        host = undefined;
      },
    };
  },
);
