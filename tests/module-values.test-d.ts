/**
 * Type test, checked by `tsc -p tsconfig.test.json` (`pnpm typecheck`, `pnpm build`): the options of
 * renderer-html reach `gwen.config.ts` as the call of the imported module, never as a top-level
 * `rendererHtml` section.
 */
import { defineConfig } from "@gwenjs/app";
import rendererHtml from "@gwenjs/renderer-html/module";

/** The call of the module is an entry of `modules`, its argument typed by the module options. */
export const called = defineConfig({
  modules: [rendererHtml({ layers: { hud: { order: 100 } }, freezeCoveredUi: true })],
});

/** The module itself, without a call, is an entry too. */
export const bare = defineConfig({ modules: [rendererHtml] });

/** A key the module options do not declare is a type error in the call. */
// @ts-expect-error `layer` is not an option of renderer-html
export const unknownKey = rendererHtml({ layer: { hud: { order: 100 } } });

/** A value of the wrong type is a type error in the call. */
// @ts-expect-error `freezeCoveredUi` is a boolean
export const wrongType = rendererHtml({ freezeCoveredUi: "yes" });

/** No package augments the config: a top-level `rendererHtml` section is a type error. */
export const section = defineConfig({
  modules: [rendererHtml],
  // @ts-expect-error the options of renderer-html are the argument of its call
  rendererHtml: { layers: { hud: { order: 100 } } },
});
