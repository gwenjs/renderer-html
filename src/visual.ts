/**
 * @file `@gwenjs/renderer-html/visual`: the boxes and the pictures a game asks for, whatever the
 * renderer, drawn as elements. The types and the rules are those of `#gwen/visual` (`@gwenjs/schema`).
 *
 * The elements live in one world layer that belongs to the renderer: it is made at the first look,
 * under every layer of order 1 or more that the game declares, over the scene of a canvas renderer at order 0.
 */

import { useEntityId } from "#gwen/actor";
import { onCleanup, useEngine } from "#gwen/core";
import { checkHexColor, pictureOf, RendererErrorCodes } from "@gwenjs/renderer-core";
import type { Picture } from "@gwenjs/renderer-core";
import type { BoxLook, HexColor, ImageLook, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { useHTML } from "./composables/use-html.js";
import { addEntryLayer, followOwner } from "./entry-layer.js";
import type { HTMLRendererHandle } from "./html-handle.js";
import { pluginHooks } from "./html-renderer-service.js";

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
  paint: (el: HTMLElement, now: L) => void,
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

  followOwner(engine, (to) => {
    awake = to;
    reveal();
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

/** The loads that failed and are told: ten actors that show one file give one error. */
const told = new WeakSet<Picture>();

/** Parts of a file, by `frame`, each as a file: CSS repeats a whole picture only. */
const cuts = new WeakMap<HTMLImageElement, Map<string, string>>();

function cutOf(source: HTMLImageElement, frame: NonNullable<ImageLook["frame"]>): string {
  const known = cuts.get(source) ?? new Map<string, string>();
  cuts.set(source, known);
  const cut = known.get(frame.join());
  if (cut !== undefined) return cut;
  const canvas = document.createElement("canvas");
  const [x, y, w, h] = frame;
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")?.drawImage(source, x, y, w, h, 0, 0, w, h);
  const url = canvas.toDataURL();
  known.set(frame.join(), url);
  return url;
}

/** The element is laid out in pixels of the file, and `scale` gives it its size in the world. */
function paintImage({ style }: HTMLElement, now: ImageLook, source: HTMLImageElement): void {
  const { frame, repeat } = now;
  const { naturalWidth, naturalHeight } = source;
  const [x, y, fw, fh] = frame ?? [0, 0, naturalWidth, naturalHeight];
  // A side never given: that of one copy, else the ratio of the part, else its size.
  const w = now.w ?? repeat?.[0] ?? (now.h === undefined ? fw : (now.h * fw) / fh);
  const h = now.h ?? repeat?.[1] ?? (now.w === undefined ? fh : (now.w * fh) / fw);
  const [copyW, copyH] = repeat ?? [w, h];
  const across = repeat ? (w / copyW) * fw : fw;
  const down = repeat ? (h / copyH) * fh : fh;
  const [ax, ay] = now.anchor ?? [0.5, 0.5];
  const left = (now.flipX ? 1 - ax : -ax) * across;
  const top = (now.flipY ? 1 - ay : -ay) * down;
  style.width = `${across}px`;
  style.height = `${down}px`;
  style.transform =
    `scale(${copyW / fw}, ${copyH / fh}) translate(${left}px, ${top}px) ` +
    `scale(${now.flipX ? -1 : 1}, ${now.flipY ? -1 : 1})`;
  const cut = frame && repeat ? cutOf(source, frame) : undefined;
  style.backgroundImage = `url(${JSON.stringify(cut ?? now.image.url)})`;
  style.backgroundPosition = cut ? "0 0" : `${-x}px ${-y}px`;
  style.backgroundSize = cut ? `${fw}px ${fh}px` : `${naturalWidth}px ${naturalHeight}px`;
  style.backgroundRepeat = repeat ? "repeat" : "no-repeat";
}

let tints = 0;

/** Multiply the colours of `el` by a filter it holds: no second picture to wait for, as a mask has. */
function paintTint(el: HTMLElement, tint: HexColor | undefined): void {
  if (tint === undefined) {
    el.style.filter = "";
    return;
  }
  if (el.firstElementChild === null) {
    const id = `gwen-tint-${tints++}`;
    el.innerHTML =
      `<svg width="0" height="0" style="position:absolute"><filter id="${id}" x="0" y="0" width="1" ` +
      `height="1" color-interpolation-filters="sRGB"><feColorMatrix/></filter></svg>`;
  }
  const digits = tint.length === 4 ? tint.replace(/\w/g, "$&$&") : tint;
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(digits.slice(at, at + 2), 16) / 255);
  const matrix = `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`;
  el.querySelector("feColorMatrix")?.setAttribute("values", matrix);
  el.style.filter = `url(#${el.querySelector("filter")?.id})`;
}

/**
 * Draws a picture, or a part of it, at the pose of the actor. Call it in the factory of the actor.
 * Nothing is drawn until the file is there. A file that cannot be loaded is told on `engine.errors`.
 */
export const useImage: VisualEntry["useImage"] = (look) => {
  if (look.tint !== undefined) checkHexColor(look.tint);
  const engine = useEngine("useImage");
  let picture: Picture | undefined;
  let url = "";
  let gone = false;
  const load = (now: ImageLook): Picture => {
    const asked = pictureOf(engine, now.image);
    url = now.image.url;
    if (asked.source !== undefined) return asked;
    asked.ready.then(
      () => {
        if (picture === asked && !gone) set({ image: now.image });
      },
      (error: unknown) => {
        if (gone || told.has(asked)) return;
        told.add(asked);
        const message = `The picture "${now.image.url}" is not drawn.`;
        const code = RendererErrorCodes.IMAGE_LOAD_FAILED;
        engine.errors.emit({ level: "error", code, message, error });
      },
    );
    return asked;
  };
  const set = useLook<ImageLook>("useImage", { ...look }, (el, now) => {
    if (picture === undefined || now.image.url !== url) picture = load(now);
    if (look.pixelated) el.style.imageRendering = "pixelated";
    if (picture.source === undefined) {
      el.style.backgroundImage = "none";
      return;
    }
    paintImage(el, now, picture.source);
    paintTint(el, now.tint);
  });
  onCleanup(() => void (gone = true));
  return {
    set(change) {
      if (change.tint !== undefined) checkHexColor(change.tint);
      set(change);
    },
  };
};

/** The same files of another origin, as CSS asks for them. */
const plain = new WeakMap<Picture, HTMLImageElement>();

/** Loads a picture before it is drawn. It rejects with `RENDERER:IMAGE_LOAD_FAILED`. */
export const preloadImage: VisualEntry["preloadImage"] = (image) => {
  const picture = pictureOf(useEngine("preloadImage"), image);
  return picture.ready.then(async () => {
    if (!picture.source?.crossOrigin || plain.has(picture)) return;
    // The browser keeps two copies of a file of another origin: with its pixels, and for CSS.
    const file = new Image();
    file.src = image.url;
    await file.decode();
    plain.set(picture, file);
  });
};
