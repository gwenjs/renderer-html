/**
 * @file The extension surface of `@gwenjs/renderer-html`: the only file an extension imports.
 *
 * An extension names the base in `requires.plugins` with literals
 * (`{ name: "@gwenjs/renderer-html", extensionApi: { major: 1, minor: 0 } }`), reads the service
 * `renderer-html:extension` in its `setup`, listens to the `renderer-html:*` hooks and registers
 * content adapters. Nothing else of the renderer is open to it.
 */

import type { ExtensionRegistry } from "@gwenjs/kit/plugin";
import type { HTMLHandle } from "@gwenjs/renderer-core";
import type { GwenExtensionService } from "@gwenjs/schema";
import "./augment.js";

export { RendererHtmlHooks } from "./hooks.js";

/** Version of the extension surface of `@gwenjs/renderer-html`. It is not the package version. */
export const RENDERER_HTML_EXTENSION_API = Object.freeze({ major: 1, minor: 0 } as const);

/** The runtime name of the renderer plugin: what an extension writes in `requires.plugins`. */
export const RENDERER_HTML_PLUGIN_NAME = "@gwenjs/renderer-html" as const;

/** A read-only view of one layer of the renderer. */
export interface HtmlLayerView {
  /** The layer name, unique in the renderer. */
  readonly name: string;
  /** `"world"` for a layer that follows the camera, `"screen"` otherwise. */
  readonly coordinate: "world" | "screen";
  /**
   * The viewport the layer declares (`def.viewportId`), `undefined` when it declares none. The
   * renderer may still bind an undeclared layer to the plugin `viewportId` option or to the first
   * viewport it sees. `gwen:hud` declares its own name, which is no viewport: it has none.
   */
  readonly viewportId: string | undefined;
  /** The outer element of the layer. For a world layer the camera transform is on its first child. */
  readonly element: HTMLElement;
}

/** What `renderer-html:frame` carries. */
export interface HtmlFrame {
  /** The `frameCount` of the engine at that render. */
  readonly frameCount: number;
}

/** Content a game mounts that the renderer does not handle itself (not a string, not an element). */
export interface HtmlContentAdapter {
  /** `true` when this adapter renders `content`. The first adapter that accepts it wins. */
  accepts(content: unknown): boolean;
  /** Renders `content` into `container` and returns the function that removes it. */
  mount(content: unknown, container: HTMLElement): () => void;
}

/** The `renderer-html:extension` service. Extensions read the layers and register adapters. */
export interface RendererHtmlExtensionService extends GwenExtensionService {
  /** The layer `name`, or `undefined` when the renderer has no such layer. */
  layer(name: string): HtmlLayerView | undefined;
  /** The static layers as declared, then the added ones (templates, `gwen:visual`, `gwen:hud`). */
  layerNames(): readonly string[];
  /** A handle on slot `slotKey` of the layer `layer`. Throws `RENDERER:UNKNOWN_LAYER` for an unknown layer. */
  allocateHandle(layer: string, slotKey: string): HTMLHandle;
  /** Adapters in registration order. A throwing adapter is reported on `engine.errors` and removed. */
  readonly contentAdapters: ExtensionRegistry<HtmlContentAdapter>;
}
