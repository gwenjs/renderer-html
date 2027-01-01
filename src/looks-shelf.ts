/**
 * @file The looks of each renderer, in their order, and the world layers that hold them. For `./visual` and `./backdrop`.
 */

import type { useEngine } from "#gwen/core";
import "./augment.js";
import type { HTMLRendererHandle } from "./html-handle.js";
import { hooksOf, looksLayers } from "./looks-layers.js";
import { webkit } from "./svg-copies.js";
import { Crowd } from "./tint-crowd.js";

type Engine = ReturnType<typeof useEngine>;

/** A look in one layer: its element is the only child of a slot of the layer, and the slot has the pose. */
export interface Face {
  readonly layer: string;
  readonly el: HTMLElement;
  readonly html: HTMLRendererHandle;
}

/** One look: an element in each layer. */
export interface Drawn {
  readonly faces: readonly Face[];
  /** How many looks were made before this one: the later one is in front at the same order. */
  readonly made: number;
  order: number;
  /** Its order changed since the last picture. */
  stale: boolean;
  /** Add the element of a layer, or take it away with its viewport. */
  open(layer: string): void;
  close(layer: string): void;
  /** Put an element in its slot, made again when the viewport that held it went away. */
  show(face: Face): void;
}

interface Shelf {
  /** The names of the layers. */
  readonly layers: readonly string[];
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

export function shelfOf(engine: Engine): Shelf {
  const { layers } = engine.inject("renderer:html");
  const known = shelves.get(layers);
  if (known !== undefined) return known;
  const clock = { game: 0, real: 0 };
  const looks: Drawn[] = [];
  /** The elements whose slot left the page with its viewport. */
  const lost = () =>
    looks.flatMap((one) =>
      one.faces
        .filter(({ el }) => !el.parentElement?.parentElement)
        .map((face) => [one, face] as const),
    );
  const names = looksLayers(engine, {
    came: (layer) => looks.forEach((one) => one.open(layer)),
    left: (layer) => looks.forEach((one) => one.close(layer)),
    lost: () => lost().forEach(([, face]) => face.html.follow(null)),
    back: () => lost().forEach(([one, face]) => one.show(face)),
  });
  const shelf: Shelf = { layers: names, looks, made: 0, stale: false, clock, crowd: new Crowd() };
  shelves.set(layers, shelf);
  const hooks = hooksOf(engine);
  hooks.hook("renderer-html:frame", () => arrange(shelf));
  hooks.hook("scene:enter", () => arrange(shelf)); // the renderer can show a level with no frame
  // At each step: a picture of the screen can have none, or two, and its hook does not tell for how long it is there.
  if (webkit())
    hooks.hook("engine:tick", (dt) => {
      clock.game += dt;
      clock.real += engine.time.realDeltaTime;
    });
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
  for (const layer of shelf.layers) {
    let next: Element | null = null;
    for (let at = looks.length - 1; at >= 0; at -= 1) {
      const slot: Element | null =
        looks[at].faces.find((face) => face.layer === layer)?.el.parentElement ?? null;
      if (looks[at].stale && slot?.parentElement && slot.nextElementSibling !== next)
        slot.parentElement.insertBefore(slot, next);
      next = slot;
    }
  }
  for (const one of looks) one.stale = false;
}
