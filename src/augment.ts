/**
 * Declaration merging: types `renderer:html` in `GwenProvides`, the `rendererHtml` section of
 * `gwen.config.ts` in `GwenModuleOptions`, and the scene option `freezeCoveredUi`. Loaded as a
 * side effect of `@gwenjs/renderer-html`.
 */

import type { InferHooks } from "@gwenjs/schema";
import type { RendererHtmlExtensionService } from "./extension.js";
import type { RendererHtmlHooks } from "./hooks.js";
import type { RendererHtmlModuleOptions } from "./html-plugin.js";
import type { HTMLRendererService } from "./html-renderer-service.js";

declare module "@gwenjs/schema" {
  interface GwenProvides {
    "renderer:html": HTMLRendererService;
    "renderer-html:extension": RendererHtmlExtensionService;
  }

  interface GwenPluginRegistry {
    "@gwenjs/renderer-html": { readonly extensionApi: { readonly major: 1; readonly minor: 0 } };
  }

  interface GwenRuntimeHooks extends InferHooks<typeof RendererHtmlHooks> {}

  interface GwenModuleOptions {
    rendererHtml?: RendererHtmlModuleOptions;
  }

  interface GwenSceneOptions {
    /**
     * On a modal overlay: the animations of the HTML UI it covers stop while it is open. Default:
     * `rendererHtml.freezeCoveredUi`, else `false`. Ignored on a scene that is not a modal overlay.
     */
    readonly freezeCoveredUi?: boolean;
  }

  /** `freezeCoveredUi`: the module flag `__GWEN_HTML_FREEZE_COVERED__`, declared in `module.ts`. */
  interface GwenFeatureRegistry {
    htmlFreezeCovered: boolean;
  }
}
