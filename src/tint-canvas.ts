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
    study.reads += 1;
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

/** STUDY, not to merge: the way of a crowd, and the time of each step. */
export const study = { way: "now", read: 0, size: 0, multiply: 0, put: 0, draw: 0, paints: 0, reads: 0, made: 0 };
Reflect.set(globalThis, "__study", study);
const looks = new Map<string, HTMLCanvasElement | ImageData>();
const MOST_LOOKS = 96;
const ids = new WeakMap<object, number>();
let idCount = 0;
const idOf = (one: object): number => {
  const known = ids.get(one) ?? (idCount += 1);
  ids.set(one, known);
  return known;
};
function recall<T extends HTMLCanvasElement | ImageData>(key: string, make: () => T): HTMLCanvasElement | ImageData {
  const known = looks.get(key);
  if (known) {
    looks.delete(key);
    looks.set(key, known);
    return known;
  }
  study.made += 1;
  const one = make();
  looks.set(key, one);
  if (looks.size > MOST_LOOKS)
    for (const [old, was] of looks) {
      if (was instanceof HTMLCanvasElement) was.width = 0;
      looks.delete(old);
      break;
    }
  return one;
}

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
  const mix = ({ plain, mixed }: Part): ImageData => {
    const { data } = mixed;
    const [r, g, b] = colour;
    if (study.way === "table" || study.way === "kept + table") {
      const [reds, greens, blues] = [r, g, b].map((by) => Uint8ClampedArray.from({ length: 256 }, (_, one) => one * by));
      if (!reds || !greens || !blues) return mixed;
      const from = new Uint32Array(plain.buffer, plain.byteOffset, plain.length >> 2);
      const to = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
      for (let at = 0; at < from.length; at += 1) {
        const one = from[at] ?? 0;
        to[at] = (one & 0xff000000) | ((blues[(one >> 16) & 255] ?? 0) << 16) | ((greens[(one >> 8) & 255] ?? 0) << 8) | (reds[one & 255] ?? 0);
      }
      return mixed;
    }
    for (let at = 0; at < data.length; at += 4) {
      data[at] = plain[at] * r;
      data[at + 1] = plain[at + 1] * g;
      data[at + 2] = plain[at + 2] * b;
    }
    return mixed;
  };
  const fill = (one: Part): boolean => {
    const context = canvas.getContext("2d");
    if (context === null || !shown) return false;
    const { way } = study;
    study.paints += 1;
    const name = () => `${way} ${idOf(shown ?? one)} ${one.key} ${colour.join()}`;
    const t0 = performance.now();
    if (way === "pixels kept") {
      const pixels = recall(name(), () => {
        const { data, width, height } = mix(one);
        return new ImageData(data.slice(), width, height);
      });
      const t1 = performance.now();
      if (pixels instanceof ImageData) context.putImageData(pixels, 0, 0);
      study.multiply += t1 - t0;
      study.put += performance.now() - t1;
      return true;
    }
    if (way === "canvases kept" || way === "kept + table") {
      const from = recall(name(), () => {
        const made = document.createElement("canvas");
        [made.width, made.height] = [canvas.width, canvas.height];
        made.getContext("2d")?.putImageData(mix(one), 0, 0);
        return made;
      });
      const t1 = performance.now();
      context.globalCompositeOperation = "copy";
      if (from instanceof HTMLCanvasElement) context.drawImage(from, 0, 0);
      study.multiply += t1 - t0;
      study.draw += performance.now() - t1;
      return true;
    }
    if (way === "card multiplies") {
      const [x = 0, y = 0, w = 0, h = 0] = one.key.split(",").map(Number);
      const [r, g, b] = colour.map((part) => Math.round(part * 255));
      context.globalCompositeOperation = "copy";
      context.drawImage(shown, x, y, w, h, 0, 0, w, h);
      context.globalCompositeOperation = "multiply";
      context.fillStyle = `rgb(${r} ${g} ${b})`;
      context.fillRect(0, 0, w, h);
      context.globalCompositeOperation = "destination-in";
      context.drawImage(shown, x, y, w, h, 0, 0, w, h);
      study.draw += performance.now() - t0;
      return true;
    }
    const pixels = way === "no multiply" ? one.mixed : mix(one);
    const t1 = performance.now();
    if (way !== "no put") context.putImageData(pixels, 0, 0);
    study.multiply += t1 - t0;
    study.put += performance.now() - t1;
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
    // With no canvas now, the next frame takes a filter.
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
        const t0 = performance.now();
        const has = study.way === "kept + table" && looks.has(`${study.way} ${idOf(source)} ${box.join()} ${now}`);
        // Its pixels are not read: a stand-in, that nobody else holds.
        const next = has ? { key: box.join(), plain: new Uint8ClampedArray(), mixed: new ImageData(1, 1), users: 9 } : partOf(source, box);
        study.read += performance.now() - t0;
        free();
        [shown, part] = [source, next];
        const t1 = performance.now();
        if (study.way === "now" || canvas.width !== box[2] || canvas.height !== box[3]) [canvas.width, canvas.height] = [box[2], box[3]];
        study.size += performance.now() - t1;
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
