/**
 * @file GwenModule for @gwenjs/renderer-html.
 *
 * Add to gwen.config.ts:
 * ```ts
 * modules: [
 *   ['@gwenjs/renderer-html', {
 *     layers: {
 *       background: { order: 0   },
 *       hud:        { order: 100 },
 *     }
 *   }]
 * ]
 * ```
 *
 * IMPORTANT: Never import from './index.js' here — never import the plugin factory either:
 * the module only declares the plugin, the build imports it.
 */

import { defineGwenModule } from "@gwenjs/kit/module";
import type { HTMLRendererPluginOptions } from "./html-plugin.js";

export default defineGwenModule<Omit<HTMLRendererPluginOptions, "renderFn">>({
  meta: {
    name: "@gwenjs/renderer-html",
    configKey: "rendererHtml",
  },
  defaults: {
    layers: { main: { order: 0 } },
  },
  setup(options, kit) {
    kit.addPlugin({
      src: "@gwenjs/renderer-html",
      export: "HTMLRendererPlugin",
      name: "@gwenjs/renderer-html",
      requires: { services: ["layerManager", "viewportManager"], optional: ["cameraManager"] },
      provides: ["renderer:html"],
      options,
    });

    kit.addAutoImports([{ name: "useHTML", from: "@gwenjs/renderer-html" }]);
  },
});
