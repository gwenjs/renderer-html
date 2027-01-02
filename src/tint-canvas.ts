/**
 * A part of a picture in a colour, painted in a canvas: the way of a tint in WebKit, which draws a filter
 * at one pixel for each unit of what holds it. Not in Chromium: it samples a canvas another way than a picture.
 */

import { createCanvasWatch } from "@gwenjs/renderer-core";
import type { CanvasWatch } from "@gwenjs/renderer-core";

/** The pixels of a part, held while a canvas shows it. They are read once, whatever the number of its colours. */
interface Part {
  readonly key: string;
  readonly plain: Uint8ClampedArray;
  /** Where each canvas mixes its colour, one after the other. */
  readonly mixed: ImageData;
  users: number;
}
const parts = new WeakMap<HTMLImageElement, Map<string, Part>>();

export type Box = readonly [x: number, y: number, w: number, h: number];
export type Rgb = readonly [r: number, g: number, b: number];

export interface TintCanvas {
  /** Read it each time: after a loss, it is the one of another canvas. */
  readonly style: CSSStyleDeclaration;
  /** What it shows, as a file. */
  file(): Promise<Blob | null>;
  /** `false`: the browser gives no canvas, or not the pixels of the file. `canPaint` then says so too. */
  paint(source: HTMLImageElement, box: Box, rgb: Rgb): boolean;
  /** The actor ends: leaves the pixels of the part. What the canvas shows stays. */
  leave(): void;
  /** Takes the canvas off, and gives its memory back now: the browser waits for a collection. */
  drop(): void;
}

/** The files that the browser gave no canvas for, or no pixels. */
const refused = new WeakSet<HTMLImageElement>();

/** A canvas and the pixels of its part take 12 bytes for each pixel: 12 MB at most. An iPhone has little memory. */
export const canPaint = (source: HTMLImageElement, [, , w, h]: Box): boolean =>
  w > 0 && h > 0 && w * h <= 1024 * 1024 && !refused.has(source);

function partOf(source: HTMLImageElement, box: Box): Part | undefined {
  const known = parts.get(source) ?? new Map<string, Part>();
  parts.set(source, known);
  const key = box.join();
  let part = known.get(key);
  if (part === undefined) {
    const [x, y, w, h] = box;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    let mixed: ImageData | undefined;
    context?.drawImage(source, -x, -y);
    try {
      mixed = context?.getImageData(0, 0, w, h);
    } catch {
      // A file that was sent to another origin on its way: its pixels are closed.
    }
    canvas.width = 0;
    if (mixed === undefined) return undefined;
    part = { key, plain: mixed.data.slice(), mixed, users: 0 };
    known.set(key, part);
  }
  part.users += 1;
  return part;
}

/** What each value of a colour becomes, rounded as a pixel is. To read it is faster than to multiply each pixel. */
const tableOf = (by: number): Uint8ClampedArray =>
  Uint8ClampedArray.from({ length: 256 }, (_, value) => value * by);

/** What paints again each canvas that stays on the page. */
const kept = new Set<() => void>();
let watch: CanvasWatch | undefined;

/**
 * Each canvas asks again: Safari can drop what listens. The new watch comes before the old one stops, so the page has
 * one WebGL context for all of them.
 */
function keep(again: () => void): void {
  kept.add(again);
  const before = watch;
  watch = createCanvasWatch(() => kept.forEach((one) => one()));
  before?.stop();
}

function forget(again: () => void): void {
  kept.delete(again);
  if (kept.size > 0) return;
  watch?.stop();
  watch = undefined;
}

/** `stays`: on the page until `leave` or `drop`. It is painted again when the browser has emptied it. */
export function tintCanvasIn(el: HTMLElement, stays = false): TintCanvas {
  let canvas = document.createElement("canvas");
  // Against a rule of the page on every canvas.
  canvas.style.cssText =
    "all:initial;display:block;visibility:inherit;pointer-events:inherit;cursor:inherit;image-rendering:inherit;transform-origin:0 0";
  el.append(canvas);
  let shown: HTMLImageElement | undefined;
  let part: Part | undefined;
  let done = "";
  let colour: Rgb = [1, 1, 1];
  const free = (): void => {
    if (part && shown && (part.users -= 1) === 0) parts.get(shown)?.delete(part.key);
    part = undefined;
    done = "";
  };
  /** `false`: the browser gives no canvas. */
  const fill = ({ plain, mixed }: Part): boolean => {
    const context = canvas.getContext("2d");
    if (context === null) return false;
    const { data } = mixed;
    const [r, g, b] = [tableOf(colour[0]), tableOf(colour[1]), tableOf(colour[2])];
    for (let at = 0; at < data.length; at += 4) {
      data[at] = r[plain[at]];
      data[at + 1] = g[plain[at + 1]];
      data[at + 2] = b[plain[at + 2]];
    }
    context.putImageData(mixed, 0, 0);
    return true;
  };
  /** On a new canvas: WebKit can show wrong colours on one that was lost. */
  const again = (): void => {
    const lost = canvas;
    canvas = document.createElement("canvas");
    canvas.style.cssText = lost.style.cssText;
    [canvas.width, canvas.height] = [lost.width, lost.height];
    lost.replaceWith(canvas);
    lost.width = 0;
    // With no canvas now, the check of the next frame gives it a filter: see `wayOf` in `visual.ts`.
    if (shown && part && !fill(part)) refused.add(shown);
  };
  if (stays) keep(again);
  return {
    get style() {
      return canvas.style;
    },
    file: () => new Promise((give) => canvas.toBlob(give)),
    paint(source, box, rgb) {
      const now = rgb.join();
      if (part === undefined || source !== shown || part.key !== box.join()) {
        const next = partOf(source, box);
        free();
        [shown, part] = [source, next];
        const [, , w, h] = box;
        // A new size empties the canvas, even the same one: WebKit is then slow to put pixels on it.
        if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      } else if (now === done) return true;
      colour = rgb;
      if (part === undefined || !fill(part)) {
        refused.add(source);
        return false;
      }
      done = now;
      return true;
    },
    leave() {
      forget(again);
      free();
    },
    drop() {
      forget(again);
      free();
      canvas.width = 0;
      canvas.remove();
    },
  };
}
