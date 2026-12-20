/**
 * Declaration merging: types `renderer:html` in `GwenProvides` and the scene option
 * `freezeCoveredUi`. Loaded as a side effect of `@gwenjs/renderer-html`. The module options are
 * typed by the call of the module, `rendererHtml({ ... })`: no config section is augmented.
 */

import type { InferHooks } from "@gwenjs/schema";
import type { RendererHtmlExtensionService } from "./extension.js";
import type { RendererHtmlHooks } from "./hooks.js";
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

  interface GwenSceneOptions {
    /**
     * On a modal overlay: the animations of the HTML UI it covers stop while it is open. Default:
     * the `freezeCoveredUi` option of `rendererHtml({ ... })`, else `false`. Ignored on a scene
     * that is not a modal overlay.
     */
    readonly freezeCoveredUi?: boolean;
  }

  /** `freezeCoveredUi`: the module flag `__GWEN_HTML_FREEZE_COVERED__`, declared in `module.ts`. */
  interface GwenFeatureRegistry {
    htmlFreezeCovered: boolean;
  }
}
