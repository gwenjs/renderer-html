/**
 * Type test, checked by `tsc -p tsconfig.test.json` (`pnpm typecheck`, `pnpm build`): a fake of the
 * service written by hand against the exported type still fits. A new required member breaks it.
 */
import { useHTML } from "@gwenjs/renderer-html";
import type { HTMLRendererService } from "@gwenjs/renderer-html";

/** Every required member of the public service, and nothing else. */
export const fake: HTMLRendererService = {
  name: "renderer:html",
  contractVersion: 1,
  layers: {},
  mount: () => {},
  unmount: () => {},
  resize: () => {},
  flush: () => {},
  getLayerElement: () => document.createElement("div"),
  allocateHandle: (layer, key) => useHTML(layer, key),
  syncFollowers: () => {},
  layerView: () => undefined,
  layerNames: () => [],
  applyViewportTransforms: () => {},
  clearViewportLayers: () => {},
  showViewportLayers: () => {},
  instantiateTemplates: () => [],
  destroyTemplateLayers: () => [],
};
