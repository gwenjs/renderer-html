/** @file The tint of a picture: what each way to draw it gives, and the canvas, the way of WebKit. */

import type { HexColor, ImageLook } from "@gwenjs/schema";
import type { Carry } from "./html-handle.js";
import { boxOf, paintImage, snap } from "./picture.js";
import { canPaint, tintCanvasIn } from "./tint-canvas.js";
import type { Box, Rgb } from "./tint-canvas.js";

/** `#rgb` or `#rrggbb`, each colour from 0 to 1. */
export function rgbOf(color: HexColor): Rgb {
  const digits = color.length === 4 ? color.replace(/\w/g, "$&$&") : color;
  const part = (at: number): number => Number.parseInt(digits.slice(at, at + 2), 16) / 255;
  return [part(1), part(3), part(5)];
}

/** The tint of one picture: by a filter on its element, in a canvas, or by a filter on its file in CSS. */
export interface Tint {
  readonly by: "filter" | "canvas" | "file";
  /** `false`: this way cannot draw it. */
  draw(now: ImageLook, source: HTMLImageElement, color: HexColor): boolean;
  readonly carry?: Carry;
  /** Whether there is now a faster way to draw the same. */
  late?(): boolean;
  /** The actor ends: the picture stays until its slot goes. */
  leave?(): void;
  /** Takes off what the tint added to the page. */
  drop(): void;
}

/** Parts of a file in one colour, each as a file. The pictures that show one hold it. */
const files = new WeakMap<HTMLImageElement, Map<string, WeakRef<HTMLImageElement> | "asked">>();

/** Frees the address of a file that nothing holds any more. */
const ended = new FinalizationRegistry<string>((url) => URL.revokeObjectURL(url));

/** The pixels of the files that are held: 4 million, 16 MB. */
const MOST = 4e6;
/** The last ones, held for an animation that comes back to them. */
const recent = new Set<HTMLImageElement>();
let held = 0;
export function hold(file: HTMLImageElement): void {
  if (!recent.delete(file)) held += file.naturalWidth * file.naturalHeight;
  recent.add(file);
  for (const old of recent) {
    if (held <= MOST) return;
    recent.delete(old);
    held -= old.naturalWidth * old.naturalHeight;
  }
}

/** The new ones, each for two frames: its picture then shows it. A slow frame can free more than the last ones before. */
const fresh = new Set<HTMLImageElement>();

/** The files that animations come back to: their pixels, and the last frame that asked for each one. */
const wanted = new Map<string, readonly [pixels: number, frame: number]>();
let sum = 0;
let crowd = false;
export function want(file: string, pixels: number, frame: number): void {
  if (!wanted.delete(file)) sum += pixels;
  wanted.set(file, [pixels, frame]);
}

/**
 * Whether the animations of the last 240 frames want more files than the ones that are held: each file would be
 * made again at each turn. It ends at three quarters, or a crowd at the limit would change its way all the time.
 */
export function crowded(frame: number): boolean {
  for (const [file, [pixels, at]] of wanted) {
    // Before too: another engine counts from 0.
    if (Math.abs(frame - at) <= 240) break;
    wanted.delete(file);
    sum -= pixels;
  }
  crowd = sum > (crowd ? 0.75 * MOST : MOST);
  return crowd;
}

/** The part in this colour, as a file that CSS paints at once: not yet decoded, a frame would be empty. */
export function fileOf(source: HTMLImageElement, box: Box, rgb: Rgb, ask: boolean) {
  const known = files.get(source) ?? new Map<string, WeakRef<HTMLImageElement> | "asked">();
  files.set(source, known);
  const key = [...box, ...rgb].join();
  const state = known.get(key);
  const file = state === "asked" ? undefined : state?.deref();
  if (file || !ask || state === "asked") return file;
  for (const [old, one] of known) if (one !== "asked" && !one.deref()) known.delete(old);
  known.set(key, "asked");
  const make = async (): Promise<void> => {
    const canvas = tintCanvasIn(document.createElement("div"));
    // A browser that gives no file gives no canvas either: `canPaint` then says so, and a filter takes the picture.
    const blob = canvas.paint(source, box, rgb) ? await canvas.file() : null;
    canvas.drop();
    if (blob === null) return;
    const made = new Image();
    // Not a `data:` address: WebKit keeps the text of each one for ever.
    made.src = URL.createObjectURL(blob);
    ended.register(made, made.src);
    await made.decode();
    hold(made);
    fresh.add(made);
    requestAnimationFrame(() => requestAnimationFrame(() => fresh.delete(made)));
    known.set(key, new WeakRef(made));
  };
  make().catch(() => undefined);
  return undefined;
}
export const PLAIN: Rgb = [1, 1, 1];

/** For WebKit: what a canvas or a cut can take. It would stop a GIF, and enlarge the pixels of an SVG. */
export const canTake = (now: ImageLook, source: HTMLImageElement, hard: boolean): boolean =>
  !/^data:image\/(gif|svg)|\.(gif|svg)([?#]|$)/i.test(now.image.url) &&
  canPaint(source, boxOf(now, source, hard ? 1 : 0));

/** For WebKit: a canvas in the element, whose size and place are those of a picture with no tint. */
export function canvasOn(el: HTMLElement, hard: boolean): Tint {
  const canvas = tintCanvasIn(el);
  return {
    by: "canvas",
    draw(now, source, color) {
      el.style.transform = paintImage(el, now, source);
      el.style.backgroundImage = "none";
      const box = boxOf(now, source, hard ? 1 : 0);
      const { frame: [x, y, w, h] = [0, 0, box[2], box[3]] } = now;
      const [left, top] = [box[0] - snap(x), box[1] - snap(y)];
      canvas.style.transform = `translate(${left}px, ${top}px)`;
      const more =
        left < 0 || top < 0 || left + box[2] > Math.ceil(w) || top + box[3] > Math.ceil(h);
      el.style.overflow = more ? "hidden" : "";
      return canvas.paint(source, box, rgbOf(color));
    },
    leave: canvas.leave,
    drop() {
      canvas.drop();
      el.style.overflow = "";
    },
  };
}

/** A large part gets no file for its colour. */
export const fits = ([, , w, h]: Box): boolean => w * h <= 256 * 256;
