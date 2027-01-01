/**
 * @file The world layers of the looks: one in the first viewport, or in the one of the option `viewportId`, for as
 * long as the renderer. Without this option, one more in each other viewport, for as long as this viewport.
 */

import type { useEngine } from "#gwen/core";
import type { HookBusBase } from "@gwenjs/schema";
import "./augment.js";
import { addEntryLayer } from "./entry-layer.js";
import type { HTMLLayer } from "./html-layer.js";
import { layerKeepers, pluginHooks } from "./html-renderer-service.js";

type Engine = ReturnType<typeof useEngine>;

const LAYER = "gwen:visual";

/** What the looks do when a layer changes, by its name. */
export interface LayerEvents {
  came(layer: string): void;
  left(layer: string): void;
  /** The viewport of the first layer left: its slots are gone. */
  lost(): void;
  /** It may be back. */
  back(): void;
}

/** The hooks of the renderer: they end with it. */
export const hooksOf = (engine: Engine): HookBusBase =>
  pluginHooks.get(engine.inject("renderer:html").layers) ?? engine.hooks;

/** Makes the layers, and tells `events` of each one that comes or leaves. Gives their names, kept up to date. */
export function looksLayers(engine: Engine, events: LayerEvents): readonly string[] {
  const { layers } = engine.inject("renderer:html");
  const viewports = engine.inject("viewportManager");
  const keeper = layerKeepers.get(layers);
  const hooks = hooksOf(engine);
  const home = addEntryLayer(engine, layers, LAYER, { order: 1, coordinate: "world" });
  const names = [LAYER];
  /** By the id of their viewport, in the order they came: the last one is in front. */
  const others = new Map<string, HTMLLayer>();
  const first = (): string | undefined => keeper?.first() ?? [...viewports.getAll().keys()][0];

  const add = (viewportId: string): void => {
    if (!keeper || keeper.only !== undefined) return;
    if (others.has(viewportId) || viewportId === first()) return;
    const name = `${LAYER}:${viewportId}`;
    const def = { order: 1, coordinate: "world", viewportId } as const;
    addEntryLayer(engine, layers, name, def, (layer) => {
      ([...others.values()].at(-1) ?? home)?.element.after(layer.element);
      others.set(viewportId, layer);
    });
    names.push(name);
    events.came(name);
  };
  const drop = (viewportId: string): boolean => {
    const name = others.get(viewportId)?.layerName;
    if (name === undefined) return false;
    others.delete(viewportId);
    names.splice(names.indexOf(name), 1);
    events.left(name);
    keeper?.remove(name);
    engine.hooks.callHook("renderer-html:layer-removed", name);
    return true;
  };
  const addAll = (): void => {
    for (const id of viewports.getAll().keys()) add(id);
  };

  // Under the layers of order 1 of the game, and viewport hooks that run after the renderer's.
  const ready = (): void => {
    others.forEach((_, id) => {
      if (id === first() || !viewports.get(id)) drop(id);
    });
    home?.element.parentElement?.prepend(home.element);
    let last = home;
    for (const layer of others.values()) {
      last?.element.after(layer.element);
      last = layer;
    }
    addAll();
    hooks.hook("viewport:remove", ({ id }) => {
      if (!drop(id)) events.lost();
    });
    hooks.hook("viewport:add", ({ id }) => {
      if (id === first()) events.back();
      else add(id);
    });
  };
  if (engine.frameCount > 0) ready();
  else {
    addAll();
    // At the end of the first frame, not painted yet, the renderer has its hooks and its layers.
    const stop = hooks.hook("renderer-html:frame", () => {
      stop();
      ready();
      events.back();
    });
  }
  return names;
}
