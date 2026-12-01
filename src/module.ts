/**
 * @file GwenModule for @gwenjs/renderer-html.
 *
 * Add to gwen.config.ts:
 * ```ts
 * modules: ['@gwenjs/renderer-html'],
 * rendererHtml: {
 *   layers: {
 *     background: { order: 0   },
 *     hud:        { order: 100 },
 *   },
 * },
 * ```
 *
 * IMPORTANT: Never import from './index.js' here — never import the plugin factory either:
 * the module only declares the plugin, the build imports it.
 */

import { defineGwenModule } from "@gwenjs/kit/module";
import type { RendererHtmlModuleOptions } from "./html-plugin.js";
import { validateRendererHtmlOptions } from "./options.js";

export default defineGwenModule<RendererHtmlModuleOptions>({
  meta: {
    name: "@gwenjs/renderer-html",
    configKey: "rendererHtml",
  },
  validate: validateRendererHtmlOptions,
  setup(options, kit) {
    kit.addPlugin({
      src: "@gwenjs/renderer-html",
      export: "HTMLRendererPlugin",
      name: "@gwenjs/renderer-html",
      requires: {
        services: ["layerManager", "viewportManager", "transform:2d"],
        optional: ["cameraManager"],
      },
      provides: ["renderer:html", "renderer-html:extension"],
      options,
    });

    kit.addAutoImports([{ name: "useHTML", from: "@gwenjs/renderer-html" }]);
  },
});
