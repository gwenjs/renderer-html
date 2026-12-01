/**
 * @file Content adapters: how `handle.mount()` renders content that is neither a string nor an
 * element, for the adapters that extensions register on `renderer-html:extension`.
 */

import type { ExtensionRegistry } from "@gwenjs/kit/plugin";
import type { GwenErrorBusBase } from "@gwenjs/schema";
import type { HtmlContentAdapter } from "./extension.js";

/** Code reported on `engine.errors` when an adapter throws; the adapter is then removed. */
export const CONTENT_ADAPTER_FAILED = "RENDERER_HTML:CONTENT_ADAPTER_FAILED";

/** Name of the registry, as it appears in the `source` of the reported error. */
export const CONTENT_ADAPTERS = "renderer-html:contentAdapters";

/**
 * What the renderer needs to call the adapters of an engine: the registry and the error bus.
 * @internal
 */
export interface ContentAdapterHost {
  readonly registry: ExtensionRegistry<HtmlContentAdapter>;
  readonly errors: GwenErrorBusBase;
}

/**
 * Render `content` into `container` with the first adapter that accepts it, in registration
 * order. An adapter that throws is reported, removed, and the next one is tried on the same
 * container. The container is emptied before each `mount`, so an adapter that wrote and then threw
 * leaves nothing next to the output of the next one. Returns the cleanup of the adapter that
 * rendered, or `undefined` when none did (the slot is then empty).
 */
export function mountWithAdapters(
  host: ContentAdapterHost,
  content: unknown,
  container: HTMLElement,
): (() => void) | undefined {
  const claimed: { cleanup?: () => void } = {};
  host.registry.invokeEach(host.errors, CONTENT_ADAPTER_FAILED, (adapter) => {
    if (claimed.cleanup !== undefined || !adapter.accepts(content)) return;
    container.replaceChildren();
    claimed.cleanup = adapter.mount(content, container);
  });
  // The last adapter may have written and then thrown: nothing is left behind for the fallback.
  if (claimed.cleanup === undefined) container.replaceChildren();
  return claimed.cleanup;
}
