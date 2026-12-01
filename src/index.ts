/**
 * @file Public API for @gwenjs/renderer-html.
 *
 * @example
 * ```ts
 * import { useHTML } from '@gwenjs/renderer-html'
 * ```
 */

// Composable
export { useHTML } from "./composables/use-html.js";

// Service factory + types
export { HTMLRenderer } from "./html-renderer-service.js";
export type { HTMLRendererOptions, HTMLRendererService } from "./html-renderer-service.js";

// Plugin
export { HTMLRendererPlugin } from "./html-plugin.js";
export type { HTMLRendererPluginOptions, RendererHtmlModuleOptions } from "./html-plugin.js";

// Layer types (for consumers defining layer configs)
export type { HTMLLayerDef, HTMLLayerTemplate } from "./html-layer.js";

// Handle internals (for framework adapters)
export type { FrameworkRenderFn, HTMLRendererHandle } from "./html-handle.js";
