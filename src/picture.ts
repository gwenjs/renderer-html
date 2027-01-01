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

/** Safari, and each browser of iOS. */
export const webkit = (): boolean => navigator.vendor.startsWith("Apple");

/**
 * WebKit makes one copy of an SVG on whole pixels of the screen: for 40.4 of them it takes 41, the last one not full, and
 * repeats it too: a line between two copies. From a file to itself, a fade is made of the pixels of the file, like a PNG.
 */
const inCopies = ({ frame, repeat, image }: ImageLook, file: string): string =>
  repeat && !frame && webkit() && /^(data:image\/svg|(?!data:).*\.svg([?#]|$))/i.test(image.url)
    ? `-webkit-cross-fade(${file}, ${file}, 1)`
    : file;

/** What CSS paints for a file whose own url would copy its whole text in each element. */
export const addresses = new WeakMap<HTMLImageElement, string>();

/** The part of the file, the size of the picture, then the size of one copy of the part. */
export function sidesOf(now: ImageLook, source: HTMLImageElement) {
  const { frame, repeat } = now;
  const part = frame ?? ([0, 0, source.naturalWidth, source.naturalHeight] as const);
  const [, , fw, fh] = part;
  // A side never given: that of one copy, else the ratio of the part, else its size.
  const w = now.w ?? repeat?.[0] ?? (now.h === undefined ? fw : (now.h * fw) / fh);
  const h = now.h ?? repeat?.[1] ?? (now.w === undefined ? fh : (now.w * fh) / fw);
  return { part, w, h, copy: repeat ?? ([w, h] as const) };
}

/** Laid out in pixels of the file. Returns what scales it to the world. `tinted`: what CSS draws for the file or its cut part. */
export function paintImage(
  { style }: HTMLElement,
  now: ImageLook,
  source: HTMLImageElement,
  tinted?: (file: string) => string,
): string {
  const { frame, repeat } = now;
  const { naturalWidth, naturalHeight } = source;
  const {
    part: [x, y, fw, fh],
    w,
    h,
    copy: [copyW, copyH],
  } = sidesOf(now, source);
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
  const box = frame && (repeat ? frame : tinted && boxOf(now, source, 0));
  const whole = addresses.get(source) ?? now.image.url;
  const file = `url(${JSON.stringify(frame && repeat ? cutOf(source, frame) : whole)})`;
  style.backgroundImage = tinted?.(file) ?? inCopies(now, file);
  const at = !box ? [-x, -y] : repeat ? [0, 0] : [box[0] - snap(x), box[1] - snap(y)];
  style.backgroundPosition = `${at[0]}px ${at[1]}px`;
  style.backgroundSize = `${box?.[2] ?? naturalWidth}px ${box?.[3] ?? naturalHeight}px`;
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
export function boxOf({ frame }: ImageLook, source: HTMLImageElement, around: number): Box {
  const { naturalWidth, naturalHeight } = source;
  const [x, y, w, h] = frame ?? [0, 0, naturalWidth, naturalHeight];
  const side = (from: number, size: number, most: number): [from: number, size: number] => {
    const start = Math.max(0, Math.floor(snap(from)) - around);
    return [start, Math.min(most, Math.ceil(snap(from) + size) + around) - start];
  };
  const [[left, wide], [top, high]] = [side(x, w, naturalWidth), side(y, h, naturalHeight)];
  return [left, top, wide, high];
}
