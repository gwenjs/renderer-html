/**
 * @file GwenModule for @gwenjs/renderer-html.
 *
 * Add to gwen.config.ts:
 * ```ts
 * import rendererHtml from '@gwenjs/renderer-html/module'
 *
 * modules: [
 *   rendererHtml({
 *     layers: {
 *       background: { order: 0   },
 *       hud:        { order: 100 },
 *     },
 *   }),
 * ],
 * ```
 *
 * IMPORTANT: Never import from './index.js' here — never import the plugin factory either:
 * the module only declares the plugin, the build imports it.
 */

import { defineGwenModule } from "@gwenjs/kit/module";
import type { RendererHtmlModuleOptions } from "./html-plugin.js";
import { validateRendererHtmlOptions } from "./options.js";

export type { RendererHtmlModuleOptions };

export default defineGwenModule<RendererHtmlModuleOptions>({
  meta: {
    name: "@gwenjs/renderer-html",
    configKey: "rendererHtml",
  },
  // What the `#gwen` entries can link to. Data only: the build reads it.
  implements: {
    visual: "@gwenjs/renderer-html/visual",
    hud: "@gwenjs/renderer-html/hud",
    backdrop: "@gwenjs/renderer-html/backdrop",
  },
  validate: validateRendererHtmlOptions,
  // A declaration, not a bare name: a bare name would turn the feature on in every build.
  features: [
    {
      name: "htmlFreezeCovered",
      flag: "__GWEN_HTML_FREEZE_COVERED__",
      // `defineScene` of the core, imported from the package or from the `#gwen` entries.
      uses: ["@gwenjs/core", "#gwen"].map((from) => ({
        call: "defineScene",
        from,
        argument: 2,
        option: "freezeCoveredUi",
        what: "defineScene({ freezeCoveredUi })",
      })),
    },
  ],
  setup(options, kit) {
    if (options.freezeCoveredUi !== undefined) kit.useFeature("htmlFreezeCovered");
    kit.addPlugin({
      src: "@gwenjs/renderer-html",
      export: "HTMLRendererPlugin",
      name: "@gwenjs/renderer-html",
      requires: {
        services: ["layerManager", "viewportManager", "transform:2d"],
        optional: ["cameraManager", "screenService"],
      },
      provides: ["renderer:html", "renderer-html:extension"],
      options,
    });

    kit.addAutoImports([{ name: "useHTML", from: "@gwenjs/renderer-html" }]);
  },
});
