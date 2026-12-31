/** @file The tint of a picture: what each way to draw it gives, and the canvas, the way of WebKit. */

import type { HexColor, ImageLook } from "@gwenjs/schema";
import type { Carry } from "./html-handle.js";
import { boxOf, paintImage, snap } from "./picture.js";
import { canPaint, tintCanvasIn } from "./tint-canvas.js";
import type { Rgb } from "./tint-canvas.js";

/** `#rgb` or `#rrggbb`, each colour from 0 to 1. */
export function rgbOf(color: HexColor): Rgb {
  const digits = color.length === 4 ? color.replace(/\w/g, "$&$&") : color;
  const part = (at: number): number => Number.parseInt(digits.slice(at, at + 2), 16) / 255;
  return [part(1), part(3), part(5)];
}

/** The tint of one picture, by a filter or in a canvas. */
export interface Tint {
  readonly by: "filter" | "canvas";
  /** `false`: this way cannot draw it. */
  draw(now: ImageLook, source: HTMLImageElement, color: HexColor): boolean;
  readonly carry?: Carry;
  /** The actor ends: the picture stays until its slot goes. */
  leave?(): void;
  /** Takes off what the tint added to the page. */
  drop(): void;
}

/** A canvas stops a file that moves, and enlarges the pixels of a drawing: these two keep a filter. */
export const canvasFor = (now: ImageLook, source: HTMLImageElement, hard: boolean): boolean =>
  !now.repeat &&
  !/^data:image\/(gif|svg)|\.(gif|svg)([?#]|$)/i.test(now.image.url) &&
  canPaint(source, boxOf(now, source, hard));

/** For WebKit: a canvas in the element, whose size and place are those of a picture with no tint. */
export function canvasOn(el: HTMLElement, hard: boolean): Tint {
  const canvas = tintCanvasIn(el);
  return {
    by: "canvas",
    draw(now, source, color) {
      el.style.transform = paintImage(el, now, source);
      el.style.backgroundImage = "none";
      const box = boxOf(now, source, hard);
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
