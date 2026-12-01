/**
 * Declaration merging: types `renderer:html` in `GwenProvides` and the `rendererHtml` section of
 * `gwen.config.ts` in `GwenModuleOptions`. Loaded as a side effect of `@gwenjs/renderer-html`.
 */

import type { RendererHtmlModuleOptions } from "./html-plugin.js";
import type { HTMLRendererService } from "./html-renderer-service.js";

declare module "@gwenjs/schema" {
  interface GwenProvides {
    "renderer:html": HTMLRendererService;
  }

  interface GwenModuleOptions {
    rendererHtml?: RendererHtmlModuleOptions;
  }
}
