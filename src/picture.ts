/** @file How an element shows a picture, or a part of it: its size, its background and the pixels of the file. */

import type { ImageLook } from "@gwenjs/schema";
import type { Box } from "./tint-canvas.js";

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

/** The element is laid out in pixels of the file. Returns the transform that gives it its size in the world. */
export function paintImage(
  { style }: HTMLElement,
  now: ImageLook,
  source: HTMLImageElement,
): string {
  const { frame, repeat } = now;
  const { naturalWidth, naturalHeight } = source;
  const [x, y, fw, fh] = frame ?? [0, 0, naturalWidth, naturalHeight];
  // A side never given: that of one copy, else the ratio of the part, else its size.
  const w = now.w ?? repeat?.[0] ?? (now.h === undefined ? fw : (now.h * fw) / fh);
  const h = now.h ?? repeat?.[1] ?? (now.w === undefined ? fh : (now.w * fh) / fw);
  const [copyW, copyH] = repeat ?? [w, h];
  if (repeat && !(copyW > 0 && copyH > 0)) {
    style.backgroundImage = "none";
    return "";
  }
  const across = repeat ? (w / copyW) * fw : fw;
  const down = repeat ? (h / copyH) * fh : fh;
  const [ax, ay] = now.anchor ?? [0.5, 0.5];
  const left = (now.flipX ? 1 - ax : -ax) * across;
  const top = (now.flipY ? 1 - ay : -ay) * down;
  // The browser rounds a side to whole pixels: it gets the next one, and `clip-path` cuts the rest.
  const [wide, high] = [Math.ceil(across), Math.ceil(down)];
  style.width = `${wide}px`;
  style.height = `${high}px`;
  style.clipPath =
    wide === across && high === down ? "" : `inset(0 ${wide - across}px ${high - down}px 0)`;
  const cut = frame && repeat ? cutOf(source, frame) : undefined;
  style.backgroundImage = `url(${JSON.stringify(cut ?? now.image.url)})`;
  style.backgroundPosition = cut ? "0 0" : `${-x}px ${-y}px`;
  style.backgroundSize = cut ? `${fw}px ${fh}px` : `${naturalWidth}px ${naturalHeight}px`;
  style.backgroundRepeat = repeat ? "repeat" : "no-repeat";
  return (
    `scale(${copyW / fw}, ${copyH / fh}) translate(${left}px, ${top}px) ` +
    `scale(${now.flipX ? -1 : 1}, ${now.flipY ? -1 : 1})`
  );
}

/** WebKit puts a background on a whole pixel of the screen, before the size of the picture. A half goes away from 0. */
export const snap = (at: number): number =>
  (Math.sign(at) * Math.round(Math.abs(at) * devicePixelRatio)) / devicePixelRatio;

/** The whole pixels of the file that a picture shows. With hard pixels, the ones around decide of its sides. */
export function boxOf({ frame }: ImageLook, source: HTMLImageElement, hard: boolean): Box {
  const { naturalWidth, naturalHeight } = source;
  const [x, y, w, h] = frame ?? [0, 0, naturalWidth, naturalHeight];
  const around = hard ? 1 : 0;
  const side = (from: number, size: number, most: number): [from: number, size: number] => {
    const start = Math.max(0, Math.floor(snap(from)) - around);
    return [start, Math.min(most, Math.ceil(snap(from) + size) + around) - start];
  };
  const [[left, wide], [top, high]] = [side(x, w, naturalWidth), side(y, h, naturalHeight)];
  return [left, top, wide, high];
}
