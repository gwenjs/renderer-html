/**
 * @file The maps of tiles and the scenery a game asks for, whatever the renderer. The types and the rules are those of
 * `#gwen/backdrop` (`@gwenjs/schema`), and the drawing is the one of `createBackdropPainter` (`@gwenjs/renderer-core`).
 *
 * In each world layer of the looks, two canvases of the size of the viewport: one behind the looks, one in front. They
 * do not have the camera transform: tiles hold together because they end on whole pixels of the screen.
 */

import { onCleanup, useEngine } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";
import {
  createBackdropPainter,
  createCanvasWatch,
  getPictureName,
  getTileGridFault,
  pictureOf,
  RendererErrorCodes,
  useOwnerVisibility,
} from "@gwenjs/renderer-core";
import type {
  Backdrop,
  BackdropGrid,
  BackdropPainter,
  BackdropView,
  CanvasWatch,
} from "@gwenjs/renderer-core";
import { GwenError } from "@gwenjs/schema";
import type { BackdropEntry, GwenSceneName, TilesLook } from "@gwenjs/schema";
import "./augment.js";
import type { HTMLLayer } from "./html-layer.js";
import { layerKeepers, leavingSlots } from "./html-renderer-service.js";
import { hooksOf } from "./looks-layers.js";
import { shelfOf } from "./looks-shelf.js";

// Under strict pnpm, a game cannot import `@gwenjs/schema`.
export type {
  BackdropHandle,
  BackdropStyle,
  SceneryLook,
  TileGrid,
  TilesHandle,
  TilesLook,
} from "@gwenjs/schema";

type Engine = ReturnType<typeof useEngine>;
type Context = CanvasRenderingContext2D;
type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** A backdrop of the game. */
interface Drawn extends Writable<Backdrop> {
  readonly scene: GwenSceneName | undefined;
  /** What `useOwnerVisibility` says. `present` is what the last picture showed. */
  awake: boolean;
}

/** The backdrops of one renderer. */
interface Backdrops {
  readonly painter: BackdropPainter;
  /** Behind the looks, in front of them. */
  readonly sides: readonly [back: Drawn[], front: Drawn[]];
  made: number;
  /** One of them changed since the last picture. */
  stale: boolean;
  /** The renderer stopped. */
  ended: boolean;
}

/** What a viewport shows: its two canvases, in the layer of its looks. */
class Screen {
  /** The view that they were drawn for. */
  seen = "";
  private readonly _canvases: [back?: Context, front?: Context] = [];

  constructor(readonly layer: HTMLLayer) {}

  draw({ sides, painter }: Backdrops, view: BackdropView): void {
    for (const front of [0, 1] as const) {
      const side = sides[front];
      // A side with no backdrop has no canvas.
      const context = side.length > 0 ? this._contextOf(front) : this.free(front);
      if (context === undefined) {
        const code = RendererErrorCodes.CANVAS_UNAVAILABLE;
        const error = new GwenError(code, "The browser gives no canvas for the screen.");
        for (const one of side) one.fail(error);
        continue;
      }
      const { canvas } = context;
      const { width, height } = view;
      if (canvas.width !== width || canvas.height !== height)
        [canvas.width, canvas.height] = [width, height];
      else context.clearRect(0, 0, width, height);
      painter.draw(context, view, side);
    }
  }

  private _contextOf(front: 0 | 1): Context | undefined {
    const context = this._canvases[front] ?? document.createElement("canvas").getContext("2d");
    if (context === null || context === this._canvases[front]) return context ?? undefined;
    context.canvas.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%";
    this.layer.element[front ? "append" : "prepend"](context.canvas);
    return (this._canvases[front] = context);
  }

  /** At once: Safari keeps the memory of a canvas that nobody holds for a long time. */
  free(front: 0 | 1): undefined {
    const canvas = this._canvases[front]?.canvas;
    this._canvases[front] = undefined;
    canvas?.remove();
    if (canvas) canvas.width = 0;
  }
}

const renderers = new WeakMap<object, Backdrops>();

/** The backdrops of the renderer of `engine`, by the `layers` record of its service. */
function backdropsOf(engine: Engine): Backdrops {
  const { layers } = engine.inject("renderer:html");
  const known = renderers.get(layers);
  if (known !== undefined) return known;
  const painter = createBackdropPainter();
  const all: Backdrops = { painter, sides: [[], []], made: 0, stale: false, ended: false };
  renderers.set(layers, all);
  const names = shelfOf(engine).layers;
  const keeper = layerKeepers.get(layers);
  const leaving = leavingSlots.get(layers);
  /** By the name of their layer. */
  const screens = new Map<string, Screen>();

  const drop = (name: string, screen: Screen): void => {
    screen.free(0);
    screen.free(1);
    screens.delete(name);
  };
  /** Not `onEmptied` of the painter: it says nothing while it keeps no canvas, as for a picture that does not repeat. */
  let watch: CanvasWatch | undefined;
  /** The browser emptied them. The next frame draws on new ones: WebKit paints wrong on one that was lost. */
  const emptied = (): void => {
    screens.forEach((screen, name) => drop(name, screen));
    all.stale = true;
  };
  const unwatch = (): undefined => void watch?.stop();
  const draw = (): void => {
    const backdrops = all.sides.flat();
    watch = backdrops.length > 0 ? (watch ?? createCanvasWatch(emptied)) : unwatch();
    for (const one of backdrops) {
      // A scene that comes in waits for the one it replaces to leave, as its looks do.
      const present = one.awake && (!leaving?.arriving || one.scene !== leaving.arriving);
      if (present !== one.present) all.stale = true;
      one.present = present;
    }
    // Its viewport left, or is another one of the same name.
    for (const [name, screen] of screens)
      if (keeper?.layers.get(name) !== screen.layer) drop(name, screen);
    let begun = false;
    for (const name of names) {
      const layer = keeper?.layers.get(name);
      // No viewport places it.
      if (!layer?.element.style.width) continue;
      // In a page that stretches the two sides unlike, the canvas is stretched in one piece.
      const density = devicePixelRatio * Math.max(layer.stretch.x, layer.stretch.y);
      const { x, y, zoom, turn: angle, stretch, element } = layer;
      // Without the two scales of the page, that the size of the element has.
      const [width, height] = [
        Math.round((parseFloat(element.style.width) / stretch.x) * density),
        Math.round((parseFloat(element.style.height) / stretch.y) * density),
      ];
      const view = { x, y, width, height, zoom, angle, density };
      const seen = Object.values(view).join();
      const screen = screens.get(name) ?? new Screen(layer);
      screens.set(name, screen);
      if (!all.stale && screen.seen === seen) continue;
      screen.seen = seen;
      if (!begun) painter.beginPicture();
      begun = true;
      screen.draw(all, view);
    }
    all.stale = false;
  };
  hooksOf(engine).hook("renderer-html:frame", draw);
  // The renderer can show a level with no frame. When it did not, the one of before is still on the screen.
  hooksOf(engine).hook("scene:enter", () => void (leaving?.waiting || draw()));
  // After an `unuse`, its actors live on.
  if (keeper)
    keeper.stop = () => {
      all.ended = true;
      watch = unwatch();
      screens.forEach((screen, name) => drop(name, screen));
      for (const one of all.sides.flat()) one.cells?.free();
      painter.end();
    };
  return all;
}

/** The style of a game, that shares nothing with its object. */
const copyOf = ({ at, parallax, ...style }: Backdrop["style"]): Backdrop["style"] => ({
  ...style,
  ...(at && { at: [at[0], at[1]] }),
  ...(parallax && { parallax: [parallax[0], parallax[1]] }),
});

/** The pictures whose failure was told: one error for each request, whatever the number of backdrops. */
const told = /* @__PURE__ */ new WeakSet<object>();

/** Draws one backdrop of the owner whose factory runs. */
function useBackdrop(
  name: string,
  { image, front = false, pixelated = false, ...look }: Omit<TilesLook, "grid">,
  cellsOf: (painter: BackdropPainter, source: HTMLImageElement) => BackdropGrid,
): { set(change: Backdrop["style"]): void } {
  const engine = useEngine(name);
  const all = backdropsOf(engine);
  const side = all.sides[front ? 1 : 0];
  let live = true;
  let refused: string | undefined;
  const one: Drawn = {
    rank: all.made++,
    smooth: !pixelated,
    style: copyOf(look),
    scene: getCurrentScope()?.scene ?? undefined,
    awake: false,
    present: false,
    cells: undefined,
    fail(error) {
      one.cells?.free();
      one.cells = undefined;
      // A game that calls `set` in each frame gets no flood.
      if (refused === String(error)) return;
      refused = String(error);
      // The browser has no name of ours for a picture that it cannot draw.
      const code = error instanceof GwenError ? error.code : RendererErrorCodes.IMAGE_LOAD_FAILED;
      const message = `The browser refuses to draw "${getPictureName(image)}".`;
      // Later: a handler can end the owner, and take it out of the list being drawn.
      queueMicrotask(() => engine.errors.emit({ level: "error", code, message, error }));
    },
  };
  const start = (): void => {
    all.stale = true;
    if (!live || all.ended || !picture.source) return;
    try {
      one.cells ??= cellsOf(all.painter, picture.source);
    } catch (error) {
      one.fail(error);
    }
  };
  // First: with no owner, it is this call that throws, with the name of the function.
  useOwnerVisibility(name, (shown) => void (one.awake = shown));
  side.push(one); // Before `onCleanup`, that takes this one off the list, and no other.
  onCleanup(() => {
    live = false;
    one.cells?.free();
    side.splice(side.indexOf(one), 1);
    all.stale = true;
    if (all.sides.flat().length === 0) all.painter.end();
  });
  const picture = pictureOf(engine, image);
  picture.ready.then(start, (error: unknown) => {
    if (!live || told.has(picture)) return;
    told.add(picture);
    const code = RendererErrorCodes.IMAGE_LOAD_FAILED;
    const message = `The picture "${getPictureName(image)}" is not drawn.`;
    engine.errors.emit({ level: "error", code, message, error });
  });
  start();
  all.painter.sort(side);
  return {
    set(change) {
      one.style = copyOf({ ...one.style, ...change });
      all.painter.sort(side);
      start();
    },
  };
}

/** Draws a map of tiles. Call it in the factory of a scene, a system or an actor. */
export const useTiles: BackdropEntry["useTiles"] = ({ grid: given, ...look }) => {
  const grid = { ...given, tiles: Array.from(given.tiles) };
  const wrong = getTileGridFault(grid);
  if (wrong) throw wrong;
  const engine = useEngine("useTiles");
  let checked = false;
  return useBackdrop("useTiles", look, (painter, source) => {
    const picture = { ref: look.image, width: source.naturalWidth, height: source.naturalHeight };
    const error = checked ? undefined : getTileGridFault(grid, picture);
    checked = true;
    if (error)
      engine.errors.emit({ level: "error", code: error.code, message: error.message, error });
    return painter.chunksOf(grid, source, picture);
  });
};

/** Draws a picture of the scenery. Call it in the factory of a scene, a system or an actor. */
export const useScenery: BackdropEntry["useScenery"] = ({ repeat, ...look }) =>
  useBackdrop("useScenery", look, (painter, source) => painter.copiesOf(source, repeat));
