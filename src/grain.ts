/** @file How large the screen shows the pixels of a file now. */

import type { ImageLook } from "@gwenjs/schema";
import { HTMLHandleImpl } from "./html-handle.js";
import type { HTMLRendererHandle } from "./html-handle.js";
import { sidesOf } from "./picture.js";
import { inCopies, stepOf } from "./svg-copies.js";

/** How many pixels of the screen a pixel of the file takes, on its shortest side, or its longest one. */
export function grainOf(
  now: ImageLook,
  source: HTMLImageElement,
  html: HTMLRendererHandle,
  side = Math.min,
): number {
  const { part, copy } = sidesOf(now, source);
  if (!(html instanceof HTMLHandleImpl)) return 1;
  const { stretch, zoom } = html._layer;
  const x = (copy[0] / part[2]) * html._placedScaleX * stretch.x;
  const y = (copy[1] / part[3]) * html._placedScaleY * stretch.y;
  return side(Math.abs(x), Math.abs(y)) * zoom * devicePixelRatio;
}

/** For an SVG in copies, in WebKit: how many pixels to make for each one of the file. 1 for any other picture. */
export function finenessOf(
  now: ImageLook,
  source: HTMLImageElement,
  html: HTMLRendererHandle,
): number {
  if (!inCopies(now)) return 1;
  const { part, copy } = sidesOf(now, source);
  const near = Math.max(copy[0] / part[2], copy[1] / part[3]) * devicePixelRatio;
  return stepOf(part[2], part[3], near, grainOf(now, source, html, Math.max));
}
