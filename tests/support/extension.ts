import { onCleanup } from "#gwen/core";
import type { GwenEngine } from "#gwen/core";
import type { GwenPlugin } from "@gwenjs/schema";
import { definePlugin } from "@gwenjs/kit/plugin";
import { expect } from "vitest";
import type {
  HtmlContentAdapter,
  HtmlFrame,
  RendererHtmlExtensionService,
} from "../../src/extension.js";

/** The `renderer-html:extension` service of `engine`. Absent is a failed assertion, never a throw. */
export function extensionOf(engine: GwenEngine): RendererHtmlExtensionService {
  const service = engine.tryInject("renderer-html:extension");
  expect(service !== undefined, "renderer-html:extension is provided").toBe(true);
  if (service === undefined) throw new Error("unreachable");
  return service;
}

/** Content the test adapters accept: an object with a `tag`, rendered as `tag:text`. */
export class Widget {
  constructor(
    readonly tag: string,
    readonly text: string,
  ) {}
  toString(): string {
    return `widget:${this.text}`;
  }
}

/** An adapter for the widgets of `tag`. It records what it accepted, mounted and removed. */
export function widgetAdapter(tag: string): HtmlContentAdapter & {
  readonly asked: unknown[];
  readonly removed: string[];
} {
  const asked: unknown[] = [];
  const removed: string[] = [];
  return {
    asked,
    removed,
    accepts(content) {
      asked.push(content);
      return content instanceof Widget && content.tag === tag;
    },
    mount(content, container) {
      const text = content instanceof Widget ? content.text : "";
      container.textContent = `${tag}:${text}`;
      return () => {
        removed.push(text);
        container.textContent = "";
      };
    },
  };
}

/** An adapter for the widgets of `tag` whose `mount` APPENDS to the container instead of overwriting it. */
export function appendingAdapter(tag: string): HtmlContentAdapter {
  return {
    accepts: (content) => content instanceof Widget && content.tag === tag,
    mount(content, container) {
      const text = content instanceof Widget ? content.text : "";
      container.append(document.createTextNode(`${tag}:${text}`));
      return () => container.replaceChildren();
    },
  };
}

/**
 * An extension of the renderer as a community author writes it (ticket C6): the base is named
 * by the object form with literals, the adapters are registered in `setup` and disposed by
 * `onCleanup`. `minor` is the minor of the extension API the extension was built for.
 */
export function adapterExtension(
  name: string,
  adapters: readonly HtmlContentAdapter[],
  minor = 0,
): GwenPlugin {
  const create = definePlugin({ provides: [] }, () => ({
    name,
    requires: { plugins: [{ name: "@gwenjs/renderer-html", extensionApi: { major: 1, minor } }] },
    setup(engine) {
      const service = engine.inject("renderer-html:extension");
      for (const adapter of adapters) onCleanup(service.contentAdapters.register(name, adapter));
    },
  }));
  return create();
}

/** An extension that listens to `renderer-html:frame` in its `setup`, through the scoped hook. */
export function frameExtension(name: string, listener: (frame: HtmlFrame) => void): GwenPlugin {
  const create = definePlugin({ provides: [] }, () => ({
    name,
    requires: {
      plugins: [{ name: "@gwenjs/renderer-html", extensionApi: { major: 1, minor: 0 } }],
    },
    setup(engine) {
      engine.hooks.hook("renderer-html:frame", listener);
    },
  }));
  return create();
}
