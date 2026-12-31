/**
 * @file `@gwenjs/renderer-html/visual`: the boxes and the pictures a game asks for, whatever the
 * renderer, drawn as elements. The types and the rules are those of `#gwen/visual` (`@gwenjs/schema`).
 *
 * The elements live in one world layer that belongs to the renderer: it is made at the first look,
 * under every layer of order 1 or more that the game declares, over the scene of a canvas renderer at order 0.
 */

import { useEntityId } from "#gwen/actor";
import { onCleanup, useEngine } from "#gwen/core";
import { GwenError } from "@gwenjs/schema";
import { checkHexColor, pictureOf, RendererErrorCodes } from "@gwenjs/renderer-core";
import type { Picture } from "@gwenjs/renderer-core";
import type { BoxLook, ImageLook, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { useHTML } from "./composables/use-html.js";
import { addEntryLayer, followOwner } from "./entry-layer.js";
import { HTMLHandleImpl } from "./html-handle.js";
import type { Carry, HTMLRendererHandle } from "./html-handle.js";
import { pluginHooks } from "./html-renderer-service.js";
import { paintImage } from "./picture.js";
import { canvasFor, canvasOn, rgbOf } from "./tint.js";
import type { Tint } from "./tint.js";

// Under strict pnpm, a game cannot import `@gwenjs/schema`.
export type {
  AssetRef,
  BoxLook,
  HexColor,
  ImageLook,
  VisualHandle,
  VisualStyle,
} from "@gwenjs/schema";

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
  const layer = addEntryLayer(engine, layers, LAYER, { order: 1, coordinate: "world" });
  const hooks = pluginHooks.get(layers) ?? engine.hooks;
  hooks.hook("renderer-html:frame", () => arrange(shelf));
  hooks.hook("scene:enter", () => arrange(shelf)); // the renderer can show a level with no frame
  /** The looks whose slot left the page with its viewport. */
  const lost = (): Drawn[] => shelf.looks.filter((one) => !one.el.parentElement?.parentElement);
  const back = (): void => lost().forEach((one) => one.show());
  // Under the layers of order 1 of the game, and viewport hooks that run after the renderer's.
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
  paint: (el: HTMLElement, now: L, html: HTMLRendererHandle) => void,
): (change: Partial<L>) => void {
  const engine = useEngine(name);
  const entity = useEntityId(name);
  const shelf = shelfOf(engine);
  const made = shelf.made++;
  const html = useHTML(LAYER, `${entity}:${made}`);
  const el = document.createElement("div");
  // One pixel, which `paint` stretches: the browser rounds a `width` to its grid before the zoom.
  el.style.cssText = "width:1px;height:1px;transform-origin:0 0";
  let now = look;
  let awake = true;

  const reveal = (): void => html.setVisible(now.visible !== false && awake);
  const write = (): void => {
    reveal();
    el.style.opacity = String(now.opacity ?? 1);
    paint(el, now, html);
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

  followOwner(
    engine,
    (to) => {
      awake = to;
      reveal();
    },
    true,
  );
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
  checkHexColor(look.color);
  const set = useLook<BoxLook>("useBox", { ...look }, (el, now) => {
    const [x, y] = now.anchor ?? [0.5, 0.5];
    el.style.transform = `scale(${now.w}, ${now.h}) translate(${-x}px, ${-y}px)`;
    el.style.background = now.color;
    el.style.borderRadius = now.round ? "50%" : "";
  });
  return {
    set(change) {
      if (change.color !== undefined) checkHexColor(change.color);
      set(change);
    },
  };
};

/** One load of a file, for all who ask it. */
interface Load {
  readonly ready: Promise<void>;
  /** There when CSS can paint the file at once. */
  source?: HTMLImageElement;
  /** What CSS paints, held for it: the browser keeps a file of another origin twice, with its pixels and without. */
  plain?: HTMLImageElement;
  /** Its failure is on `engine.errors`: ten actors that show one file give one error. */
  told?: true;
}
const loads = new WeakMap<Picture, Load>();

function loadOf(engine: Engine, image: ImageLook["image"]): Load {
  const picture = pictureOf(engine, image);
  const known = loads.get(picture);
  if (known !== undefined) return known;
  const finish = async (): Promise<void> => {
    await picture.ready;
    if (picture.source?.crossOrigin) {
      load.plain = new Image();
      load.plain.src = image.url;
      await load.plain.decode().catch((cause: unknown) => {
        // The next one who asks tries again.
        loads.delete(picture);
        const message = `The picture "${image.url}" cannot be loaded.`;
        throw new GwenError(RendererErrorCodes.IMAGE_LOAD_FAILED, message, { cause });
      });
    }
    load.source = picture.source;
  };
  const load: Load = { ready: finish() };
  loads.set(picture, load);
  return load;
}

let tints = 0;

/**
 * Multiply the colours of a picture by a filter: no second picture to wait for, as a mask has.
 * The browser draws what a filter holds upright, then turns the result: smoothed twice, it is
 * softer. So nothing over the filter turns: `pic`, in it, draws the picture, with the turn and the scale of the actor.
 * With no turn, all is over the filter, as with no tint: the browser then samples the same pixels.
 */
function filterOn(el: HTMLElement): Tint {
  const id = `gwen-tint-${tints++}`;
  const pic = document.createElement("div");
  pic.style.transformOrigin = "0 0";
  // The zone of the filter, about the actor: what is out of it is cut. No picture is that large.
  el.innerHTML =
    `<svg width="0" height="0" style="position:absolute"><filter id="${id}" filterUnits="userSpaceOnUse" ` +
    `x="-1e7" y="-1e7" width="2e7" height="2e7" color-interpolation-filters="sRGB">` +
    `<feColorMatrix/></filter></svg>`;
  el.prepend(pic);
  el.style.backgroundImage = "none";
  el.style.clipPath = el.style.transform = "";
  el.style.filter = `url(#${id})`;
  const matrix = el.querySelector("feColorMatrix");
  let own = "";
  let pose = "";
  const place = (): void => {
    pic.style.transform = pose && pose + own;
    el.style.transform = pose ? "" : own;
  };
  return {
    by: "filter",
    draw(now, source, color) {
      const [r, g, b] = rgbOf(color);
      matrix?.setAttribute("values", `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`);
      own = paintImage(pic, now, source);
      place();
      return true;
    },
    drop() {
      el.replaceChildren();
      el.style.filter = "";
    },
    carry(rotation, x, y) {
      const quarters = rotation / (Math.PI / 2);
      const near = Math.round(quarters);
      // In degrees, a quarter turn is exact: in radians, it takes 1/16 of the pixel next to each one.
      const turn = Math.abs(quarters - near) < 1e-6 ? `${near * 90}deg` : `${rotation}rad`;
      const now = rotation === 0 ? "" : `rotate(${turn}) scale(${x}, ${y}) `;
      if (now !== pose) {
        pose = now;
        place();
      } // else it only moves
      return pose !== "";
    },
  };
}

/**
 * From now on `carry` takes the turn of the slot, and the scale with it. `undefined`: the slot has them again.
 * Not in WebKit, on iOS too: it draws a filter at one pixel for each unit of what holds it. In units of the
 * world, a camera with a zoom would then enlarge a small picture. In pixels of the file, less so.
 */
function carryBy(html: HTMLRendererHandle, carry: Carry | undefined): void {
  if (!(html instanceof HTMLHandleImpl) || navigator.vendor.startsWith("Apple")) return;
  html._carry = carry;
  const [turn, x, y] = [html._placedRotation, html._placedScaleX, html._placedScaleY];
  const none = carry?.(turn, x, y) || (turn === 0 && x === 1 && y === 1);
  const pose = none ? "" : ` rotate(${turn}rad) scale(${x}, ${y})`;
  const slot = html._placedSlot;
  if (slot) slot.style.transform = `translate(${html._placedX}px, ${html._placedY}px)${pose}`;
}

/**
 * Draws a picture, or a part of it, at the pose of the actor. Call it in the factory of the actor.
 * Nothing is drawn until the file is there. A file that cannot be loaded is told on `engine.errors`.
 */
export const useImage: VisualEntry["useImage"] = (look) => {
  if (look.tint !== undefined) checkHexColor(look.tint);
  const engine = useEngine("useImage");
  let load: Load | undefined;
  let url = "";
  let gone = false;
  let tint: Tint | undefined;
  const webkit = navigator.vendor.startsWith("Apple");
  const hard = look.pixelated === true;
  const turn = (html: HTMLRendererHandle, make?: () => Tint): void => {
    tint?.drop();
    tint = make?.();
    carryBy(html, tint?.carry);
  };
  const ask = (now: ImageLook): Load => {
    const asked = loadOf(engine, now.image);
    url = now.image.url;
    if (asked.source !== undefined) return asked;
    asked.ready.then(
      () => {
        if (load === asked && !gone) set({ image: now.image });
      },
      (error: unknown) => {
        if (gone || asked.told) return;
        asked.told = true;
        const message = `The picture "${now.image.url}" is not drawn.`;
        const code = RendererErrorCodes.IMAGE_LOAD_FAILED;
        engine.errors.emit({ level: "error", code, message, error });
      },
    );
    return asked;
  };
  const set = useLook<ImageLook>("useImage", { ...look }, (el, now, html) => {
    if (load === undefined || now.image.url !== url) load = ask(now);
    if (hard) el.style.imageRendering = "pixelated";
    const { source } = load;
    // White multiplies by one: a filter would only round the pixels of the sides.
    const color = source === undefined || /^#f+$/i.test(now.tint ?? "#f") ? undefined : now.tint;
    if (color === undefined) {
      if (tint) turn(html);
    } else if (webkit && !gone && source && canvasFor(now, source, hard)) {
      if (tint?.by !== "canvas") turn(html, () => canvasOn(el, hard));
    } else if (tint?.by !== "filter") turn(html, () => filterOn(el));
    if (source === undefined) {
      el.style.backgroundImage = "none";
      return;
    }
    if (tint === undefined || color === undefined) el.style.transform = paintImage(el, now, source);
    else if (!tint.draw(now, source, color)) {
      turn(html, () => filterOn(el));
      tint.draw(now, source, color);
    }
  });
  onCleanup(() => {
    gone = true;
    tint?.leave?.();
  });
  return {
    set(change) {
      if (change.tint !== undefined) checkHexColor(change.tint);
      set(change);
    },
  };
};

/** Loads a picture before it is drawn. It rejects with `RENDERER:IMAGE_LOAD_FAILED`. */
export const preloadImage: VisualEntry["preloadImage"] = (image) =>
  loadOf(useEngine("preloadImage"), image).ready;
