import { defineHooks } from "#gwen/core";
import type { HtmlFrame, HtmlLayerView } from "./extension.js";

/**
 * The runtime hooks `@gwenjs/renderer-html` emits, all in the `renderer-html` namespace.
 * `augment.ts` merges them into `GwenRuntimeHooks`.
 */
export const RendererHtmlHooks = defineHooks({
  /** Fired once per render, after the layers are flushed and the camera transforms applied. */
  "renderer-html:frame": (_frame: HtmlFrame): void => undefined,
  /** Fired when a template layer is created for a viewport, and for the ones of `./visual` and `./hud`. Static layers fire nothing. */
  "renderer-html:layer-added": (_layer: HtmlLayerView): void => undefined,
  /** Fired when a template layer is removed with its viewport. */
  "renderer-html:layer-removed": (_name: string): void => undefined,
});
