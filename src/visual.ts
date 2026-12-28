/**
 * @file `@gwenjs/renderer-html/visual`: the boxes a game asks for, whatever the renderer, drawn as
 * elements. The types and the rules are those of `#gwen/visual` (`@gwenjs/schema`).
 *
 * The elements live in one world layer that belongs to the renderer: it is made at the first look,
 * under every layer of order 0 or more that the game declares.
 */

import { onDisable, onEnable, useEntityId } from "#gwen/actor";
import { isEntityDormant, onCleanup, useEngine } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";
import type { BoxLook, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { useHTML } from "./composables/use-html.js";
import type { HTMLRendererHandle } from "./html-handle.js";
import { layerAdders, pluginHooks } from "./html-renderer-service.js";

// Under strict pnpm, a game cannot import `@gwenjs/schema`.
export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

type Engine = ReturnType<typeof useEngine>;

const LAYER = "gwen:visual";

/** One look: its element is the only child of a slot of the layer, and the slot has the pose. */
interface Drawn {
  readonly el: HTMLElement;
  readonly html: HTMLRendererHandle;
  /** How many looks were made before this one: the later one is in front at the same order. */
  readonly made: number;
  order: number;
  /** Its order changed since the last picture. */
  stale: boolean;
  /** Put the element in its slot, made again when the viewport that held it went away. */
  show(): void;
}

interface Shelf {
  /** Sorted like the slots in the page: by order, then by age. The last one is in front. */
  readonly looks: Drawn[];
  made: number;
  /** One of the looks is. */
  stale: boolean;
}

/** The looks of each renderer, by the `layers` record of its service. */
const shelves = new WeakMap<object, Shelf>();

function shelfOf(engine: Engine): Shelf {
  const { layers } = engine.inject("renderer:html");
  const known = shelves.get(layers);
  if (known !== undefined) return known;
  const shelf: Shelf = { looks: [], made: 0, stale: false };
  shelves.set(layers, shelf);
  const layer = layerAdders.get(layers)?.(LAYER, { order: 0, coordinate: "world" });
  if (layer !== undefined) {
    layer.element.style.pointerEvents = "none";
    engine.hooks.callHook("renderer-html:layer-added", layer.view);
  }
  const hooks = pluginHooks.get(layers) ?? engine.hooks;
  hooks.hook("renderer-html:frame", () => arrange(shelf));
  /** The looks whose slot left the page with its viewport. */
  const lost = (): Drawn[] => shelf.looks.filter((one) => !one.el.parentElement?.parentElement);
  const back = (): void => lost().forEach((one) => one.show());
  // Under the layers of order 0 of the game, and viewport hooks that run after the renderer's.
  const ready = (): void => {
    layer?.element.parentElement?.prepend(layer.element);
    hooks.hook("viewport:remove", () => lost().forEach((one) => one.html.follow(null)));
    hooks.hook("viewport:add", back);
  };
  if (engine.frameCount > 0) ready();
  else {
    // At the end of the first frame, not painted yet, the renderer has its hooks and its layers.
    const stop = hooks.hook("renderer-html:frame", () => {
      stop();
      ready();
      back();
    });
  }
  return shelf;
}

/**
 * Put the slots in the order of the looks, once per picture. Only a look whose order changed can
 * move, and it moves when its neighbour is another one: a crowd that moves together writes nothing.
 */
function arrange(shelf: Shelf): void {
  if (!shelf.stale) return;
  shelf.stale = false;
  const { looks } = shelf;
  looks.sort((one, other) => one.order - other.order || one.made - other.made);
  let next: Element | null = null;
  for (let at = looks.length - 1; at >= 0; at -= 1) {
    const one = looks[at];
    const slot = one.el.parentElement;
    if (one.stale && slot?.parentElement && slot.nextElementSibling !== next)
      slot.parentElement.insertBefore(slot, next);
    one.stale = false;
    next = slot;
  }
}

/**
 * One element at the drawn pose of the actor whose factory runs. `paint` writes what is proper to
 * the kind of look, at the start and on a `set` of anything but the order.
 */
function useLook<L extends VisualStyle>(
  name: string,
  look: L,
  paint: (el: HTMLElement, now: L) => void,
): (change: Partial<L>) => void {
  const engine = useEngine(name);
  const entity = useEntityId(name);
  const scope = getCurrentScope();
  const shelf = shelfOf(engine);
  const made = shelf.made++;
  const html = useHTML(LAYER, `${entity}:${made}`);
  const el = document.createElement("div");
  // One pixel, which `paint` stretches: the browser rounds a `width` to its grid before the zoom.
  el.style.cssText = "width:1px;height:1px;transform-origin:0 0";
  let now = look;
  // At the start only in dev, for a hot replace. An actor with no component never reads as dormant.
  let pooled = scope?.state === "dormant" || isEntityDormant(engine, entity);

  const reveal = (): void => html.setVisible(now.visible !== false && !pooled);
  const write = (): void => {
    reveal();
    el.style.opacity = String(now.opacity ?? 1);
    paint(el, now);
  };
  const one: Drawn = {
    el,
    html,
    made,
    order: now.order ?? 0,
    stale: true,
    show() {
      html.mount(el);
      html.follow(entity);
      reveal();
    },
  };
  one.show();
  shelf.looks.push(one);
  shelf.stale = true;
  write();

  const sleep = (to: boolean): void => {
    pooled = to;
    reveal();
  };
  // Under a modal overlay the state of an actor is `covered`, in its pool or not: its pool tells.
  onDisable(() => sleep(true));
  onEnable(() => sleep(false));
  scope?.onStateChange((state) => {
    if (state === "dormant" || state === "active") sleep(state === "dormant");
  });
  onCleanup(() => void shelf.looks.splice(shelf.looks.indexOf(one), 1));

  return (change) => {
    now = { ...now, ...change };
    const order = now.order ?? 0;
    if (order !== one.order) {
      one.order = order;
      one.stale = shelf.stale = true;
    }
    for (const key in change) if (key !== "order") return write();
  };
}

/** Draws a box of one colour at the pose of the actor. Call it in the factory of the actor. */
export const useBox: VisualEntry["useBox"] = (look) => {
  const set = useLook<BoxLook>("useBox", { ...look }, (el, now) => {
    const [x, y] = now.anchor ?? [0.5, 0.5];
    el.style.transform = `scale(${now.w}, ${now.h}) translate(${-x}px, ${-y}px)`;
    el.style.background = now.color;
    el.style.borderRadius = now.round ? "50%" : "";
  });
  return { set: (change) => set(change) };
};
