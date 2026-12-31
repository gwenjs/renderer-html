/**
 * @file `@gwenjs/renderer-html/visual`: the boxes and the pictures a game asks for, whatever the
 * renderer, drawn as elements. The types and the rules are those of `#gwen/visual` (`@gwenjs/schema`).
 *
 * The elements live in one world layer that belongs to the renderer: it is made at the first look,
 * under every layer of order 1 or more that the game declares, over the scene of a canvas renderer at order 0.
 */

import { useEntityId } from "#gwen/actor";
import { onCleanup, useEngine } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";
import { GwenError } from "@gwenjs/schema";
import {
  checkHexColor,
  pictureOf,
  RendererErrorCodes,
  useOwnerVisibility,
} from "@gwenjs/renderer-core";
import type { Picture } from "@gwenjs/renderer-core";
import type { BoxLook, HexColor, ImageLook, VisualEntry, VisualStyle } from "@gwenjs/schema";
import "./augment.js";
import { useHTML } from "./composables/use-html.js";
import { addEntryLayer } from "./entry-layer.js";
import { HTMLHandleImpl } from "./html-handle.js";
import type { Carry, HTMLRendererHandle } from "./html-handle.js";
import { pluginHooks } from "./html-renderer-service.js";
import { boxOf, paintImage, sidesOf } from "./picture.js";
import { canTake, canvasOn, fileOf, fits, hold, PLAIN, rgbOf } from "./tint.js";
import type { Tint } from "./tint.js";
import { Crowd, Loop, NONE, numberOf, want } from "./tint-crowd.js";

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

/** Safari, and each browser of iOS. */
const webkit = (): boolean => navigator.vendor.startsWith("Apple");
/**
 * Upright and smaller than its file at the same scale on both sides, WebKit draws a part with the pixels around it,
 * on another grid. A cut does not have them. Two scales that differ give it the grid of all the others.
 */
const NUDGE = "1 1.00001";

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
  /** The seconds of the game, and the ones of a scene that goes on in its pauses. For WebKit. */
  readonly clock: { game: number; real: number };
  readonly crowd: Crowd;
}

/** The looks of each renderer, by the `layers` record of its service. */
const shelves = new WeakMap<object, Shelf>();

const hooksOf = (engine: Engine) =>
  pluginHooks.get(engine.inject("renderer:html").layers) ?? engine.hooks;

function shelfOf(engine: Engine): Shelf {
  const { layers } = engine.inject("renderer:html");
  const known = shelves.get(layers);
  if (known !== undefined) return known;
  const clock = { game: 0, real: 0 };
  const shelf: Shelf = { looks: [], made: 0, stale: false, clock, crowd: new Crowd() };
  shelves.set(layers, shelf);
  const layer = addEntryLayer(engine, layers, LAYER, { order: 1, coordinate: "world" });
  const hooks = hooksOf(engine);
  hooks.hook("renderer-html:frame", () => arrange(shelf));
  hooks.hook("scene:enter", () => arrange(shelf)); // the renderer can show a level with no frame
  // At each step: a picture of the screen can have none, or two, and its hook does not tell for how long it is there.
  if (webkit())
    hooks.hook("engine:tick", (dt) => {
      clock.game += dt;
      clock.real += engine.time.realDeltaTime;
    });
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

  // The slot hides with its scene, on the picture that shows the next one.
  const show = (to: boolean): void => {
    awake = to;
    reveal();
  };
  useOwnerVisibility(name, show, { sleepHides: false });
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

/** An SVG filter in the element, that multiplies by a colour. */
function matrixIn(el: HTMLElement, zone: string): { url: string; mix(color: HexColor): void } {
  const id = `gwen-tint-${tints++}`;
  el.innerHTML =
    `<svg width="0" height="0" style="position:absolute"><filter id="${id}" ${zone} ` +
    `color-interpolation-filters="sRGB"><feColorMatrix/></filter></svg>`;
  const matrix = el.querySelector("feColorMatrix");
  return {
    url: `url(#${id})`,
    mix(color) {
      const [r, g, b] = rgbOf(color);
      matrix?.setAttribute("values", `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`);
    },
  };
}

/**
 * Multiply the colours of a picture by a filter: no second picture to wait for, as a mask has.
 * The browser draws what a filter holds upright, then turns the result: smoothed twice, it is
 * softer. So nothing over the filter turns: `pic`, in it, draws the picture, with the turn and the scale of the actor.
 * With no turn, all is over the filter, as with no tint: the browser then samples the same pixels.
 */
function filterOn(el: HTMLElement): Tint {
  const pic = document.createElement("div");
  pic.style.transformOrigin = "0 0";
  // The zone of the filter, about the actor: what is out of it is cut. No picture is that large.
  const { url, mix } = matrixIn(
    el,
    `filterUnits="userSpaceOnUse" x="-1e7" y="-1e7" width="2e7" height="2e7"`,
  );
  el.prepend(pic);
  el.style.backgroundImage = "none";
  el.style.clipPath = el.style.transform = "";
  el.style.filter = url;
  let own = "";
  let pose = "";
  const place = (): void => {
    pic.style.transform = pose && pose + own;
    el.style.transform = pose ? "" : own;
  };
  return {
    by: "filter",
    draw(now, source, color) {
      mix(color);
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

/** After so many frames with the same colour, the tint is worth a file. */
const CALM = 10;

/** The part of a picture in its colour, as a file. */
function dyeOf(now: ImageLook, source: HTMLImageElement, color: HexColor, ask: boolean) {
  const box = (now.repeat && now.frame) || boxOf(now, source, 0);
  return fits(box[2] * box[3]) ? fileOf(source, box, rgbOf(color), ask) : undefined;
}

/**
 * For WebKit: CSS filters the file, then draws it like any other. The only way that is right for a picture drawn
 * with fewer pixels than its file has, and for `repeat`. The part is cut first: CSS would filter a whole sheet each
 * time. And it filters again each time that the picture moves, too slow for a crowd: a colour that stays gets a file.
 */
function fileOn(el: HTMLElement): Tint {
  const { url, mix } = matrixIn(el, `x="0" y="0" width="1" height="1"`);
  /** Held while they show. */
  let dye: HTMLImageElement | undefined;
  let cut: HTMLImageElement | undefined;
  let late = (): boolean => false;
  return {
    by: "file",
    draw(now, source, color) {
      dye = dyeOf(now, source, color, false);
      const cutOf = (): HTMLImageElement | undefined =>
        now.frame && !now.repeat ? fileOf(source, boxOf(now, source, 0), PLAIN, false) : undefined;
      cut = cutOf();
      // Not both among the last ones: the cut waits here for another colour, and would take the place of a dye.
      const file = dye ?? cut;
      if (file) hold(file);
      // The cut too: decoded after the dye, nothing would hold it for the next colour.
      late = () =>
        (!dye && dyeOf(now, source, color, false) !== undefined) || (!cut && cutOf() !== undefined);
      mix(color);
      el.style.transform = paintImage(el, now, source, (file) =>
        dye ? `url(${dye.src})` : `filter(${cut ? `url(${cut.src})` : file}, ${url})`,
      );
      return true;
    },
    late: () => late(),
    drop: () => el.replaceChildren(),
  };
}

/** How many pixels of the screen a pixel of the file takes, on its shortest side. */
function grainOf(now: ImageLook, source: HTMLImageElement, html: HTMLRendererHandle): number {
  const { part, copy } = sidesOf(now, source);
  if (!(html instanceof HTMLHandleImpl)) return 1;
  const { stretch, zoom } = html._layer;
  const x = (copy[0] / part[2]) * html._placedScaleX * stretch.x;
  const y = (copy[1] / part[3]) * html._placedScaleY * stretch.y;
  return Math.min(Math.abs(x), Math.abs(y)) * zoom * devicePixelRatio;
}

/**
 * From now on `carry` takes the turn of the slot, and the scale with it. `undefined`: the slot has them again.
 * Not in WebKit, on iOS too: it draws a filter at one pixel for each unit of what holds it. In units of the
 * world, a camera with a zoom would then enlarge a small picture. In pixels of the file, less so.
 */
function carryBy(html: HTMLRendererHandle, carry: Carry | undefined): void {
  if (!(html instanceof HTMLHandleImpl) || webkit()) return;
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
  /** For WebKit, at each frame: paint again when a zoom, a scale or a decoded file asks for another way. */
  let check: (() => void) | undefined;
  /** The part of the last frame, and for how many frames. */
  let part = "";
  let stay = 0;
  /** A part is one that stays after so many: more than the last one, that moved on. */
  let wait = CALM;
  const loop = new Loop();
  useEntityId("useImage"); // out of an actor, it throws before it adds the layer
  const { clock, crowd } = shelfOf(engine);
  const scope = getCurrentScope();
  /** When this part came, on both clocks: a pool can give the actor to a scene that has the other one. */
  let since = { ...clock };
  /** This part stays: the animation, if there was one, has stopped on it. */
  let still = false;
  /** The files that this animation wants. */
  let wish = NONE;
  let wishes = false;
  /** The colour, and the number of frames since it came. */
  let last: HexColor | undefined;
  let calm = 0;
  let tint: Tint | undefined;
  const hard = look.pixelated === true;
  const turn = (html: HTMLRendererHandle, make?: () => Tint): void => {
    tint?.drop();
    tint = make?.();
    carryBy(html, tint?.carry);
  };
  /** For WebKit. `ask`: make the files that are not there. */
  const wayOf = (
    el: HTMLElement,
    now: ImageLook,
    source: HTMLImageElement,
    html: HTMLRendererHandle,
    color: HexColor,
    ask: boolean,
  ): Tint["by"] => {
    if (gone || !canTake(now, source, hard)) return "filter";
    // Hard pixels are as right in a canvas. Up to 1.1, a picture that comes near keeps its way: both are right there.
    const enough = tint?.by === "file" ? 1.1 : 1;
    if (!now.repeat && (hard || grainOf(now, source, html) >= enough)) return "canvas";
    const box = boxOf(now, source, 0);
    const moves = !now.repeat && now.frame && (part !== box.join() || !still);
    // Its files would be made again at each turn.
    if (moves && crowd.counts(clock.game)) return "canvas";
    const dye = dyeOf(now, source, color, ask && calm >= CALM);
    if (now.repeat || !now.frame) return "file";
    if (!dye && !fileOf(source, box, PLAIN, ask)) return "canvas";
    // A part that moves on soon stays as it came: it would go from soft to sharp each time. After that, for a colour
    // that stays, its own file comes at once: no filter for so few frames.
    const soon = stay < wait || (!dye && calm >= CALM && fits(box[2] * box[3]));
    return tint?.by === "canvas" && part === box.join() && soon ? "canvas" : "file";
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
    // Or WebKit draws each picture of the page coarsely, for as long as one of them changes of size.
    else if (webkit()) el.style.imageRendering = "optimizeQuality";
    const { source } = load;
    // White multiplies by one: a filter would only round the pixels of the sides.
    const color = source === undefined || /^#f+$/i.test(now.tint ?? "#f") ? undefined : now.tint;
    if (color !== last) calm = 0;
    last = color;
    check =
      !webkit() || !source || !canTake(now, source, hard)
        ? undefined
        : () => {
            const nudged = !!now.frame && !now.repeat && !hard && grainOf(now, source, html) < 1;
            if (nudged !== (el.style.scale !== "")) el.style.scale = nudged ? NUDGE : "";
            const before = part;
            const box = boxOf(now, source, 0);
            part = box.join();
            const rest = scope?.realTime ? clock.real - since.real : clock.game - since.game;
            if (part !== before) {
              wait = CALM + (stay < 60 ? stay : 0);
              if (stay > 0) loop.left(rest);
              since = { ...clock };
            }
            stay = part === before ? stay + 1 : 0;
            const other = stay === 1 && loop.next(`${numberOf(source)} ${part}`, box[2] * box[3]);
            // A pose of an animation stays too: it would go from soft to sharp at each turn.
            still = loop.moved ? stay > 0 && rest >= 1 && rest >= loop.stop() : stay >= wait;
            const wanting = nudged && color !== undefined && calm >= CALM && !still;
            if (wanting !== wishes || (wanting && other)) {
              const rgb = color === undefined ? "" : rgbOf(color).join();
              const nameOf = (one: string, pixels: number): string =>
                `${one} ${fits(pixels) ? rgb : ""}`;
              wish = want(wanting ? loop.files(nameOf) : NONE, wish);
              wishes = wanting;
            }
            if (color === undefined) return;
            calm += 1;
            // A file for a part that stays or comes back: not for each one of a picture that scrolls.
            const ask = stay >= wait || (stay > 0 && loop.back);
            if (wayOf(el, now, source, html, color, ask) !== tint?.by || tint.late?.())
              set({ tint: now.tint });
          };
    if (!check) {
      wish = want(NONE, wish);
      wishes = false;
    }
    if (color === undefined) {
      if (tint) turn(html);
    } else if (source) {
      const by = webkit() ? wayOf(el, now, source, html, color, false) : "filter";
      if (tint?.by !== by)
        turn(html, () =>
          by === "canvas" ? canvasOn(el, hard) : by === "file" ? fileOn(el) : filterOn(el),
        );
    }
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
  if (webkit()) onCleanup(hooksOf(engine).hook("renderer-html:frame", () => check?.()));
  onCleanup(() => {
    gone = true;
    check = undefined;
    wish = want(NONE, wish);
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
