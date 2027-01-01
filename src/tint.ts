/** @file The tint of a picture: what each way to draw it gives, and the canvas, the way of WebKit. */

import type { HexColor, ImageLook } from "@gwenjs/schema";
import type { Carry } from "./html-handle.js";
import { boxOf, paintImage, snap } from "./picture.js";
import { canPaint, tintCanvasIn } from "./tint-canvas.js";
import type { Box, Rgb } from "./tint-canvas.js";
import { most } from "./tint-crowd.js";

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
type State = HTMLImageElement | WeakRef<HTMLImageElement> | "asked";
const files = new WeakMap<HTMLImageElement, Map<string, State>>();
const read = (state: State | undefined): HTMLImageElement | undefined =>
  state === "asked" ? undefined : state instanceof WeakRef ? state.deref() : state;

/** Frees the address of a file that nothing holds any more. */
const ended = new FinalizationRegistry<string>((url) => URL.revokeObjectURL(url));

/** The last ones, held for an animation that comes back to them: `MOST` pixels. */
const recent = new Set<HTMLImageElement>();
let held = 0;
export function hold(file: HTMLImageElement): void {
  if (!recent.delete(file)) held += file.naturalWidth * file.naturalHeight;
  recent.add(file);
  for (const old of recent) {
    if (held <= most()) return;
    recent.delete(old);
    held -= old.naturalWidth * old.naturalHeight;
  }
}

/** The part in this colour, as a file that CSS paints at once: not yet decoded, a frame would be empty. */
export function fileOf(source: HTMLImageElement, box: Box, rgb: Rgb, ask: boolean) {
  const known = files.get(source) ?? new Map<string, State>();
  files.set(source, known);
  const key = [...box, ...rgb].join();
  const state = known.get(key);
  const file = read(state);
  if (file || !ask || state === "asked") return file;
  for (const [old, one] of known) if (one !== "asked" && !read(one)) known.delete(old);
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
    // Held here until its pictures had a frame to show it: when many are made at once, the last 16 MB are not all.
    // Ten frames of the screen: a game can have fewer of them than it.
    known.set(key, made);
    let left = 10;
    const leave = (): void => {
      left -= 1;
      if (left > 0) requestAnimationFrame(leave);
      else known.set(key, new WeakRef(made));
    };
    leave();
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
  const canvas = tintCanvasIn(el, true);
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
export const fits = (pixels: number): boolean => pixels <= 256 * 256;
