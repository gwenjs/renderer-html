/** @file An SVG in copies, in WebKit: drawn for the pixels of the screen, with no line between two copies. */

import type { ImageLook } from "@gwenjs/schema";

/** Safari, and each browser of iOS. */
export const webkit = (): boolean => navigator.vendor.startsWith("Apple");

/** The most pixels of one copy: 16 MB. */
const MOST = 4_194_304;

export const inCopies = ({ frame, repeat, image }: ImageLook): boolean =>
  webkit() &&
  repeat !== undefined &&
  !frame &&
  /^(data:image\/svg|(?!data:).*\.svg([?#]|$))/i.test(image.url);

/**
 * WebKit makes one copy of an SVG on whole pixels of the screen: for 40.4 of them it takes 41, the last one not full, and
 * repeats it too: a line between two copies. From a file to itself, a fade is made of the pixels of the file, like a PNG.
 * `by`: how many it makes for each one that the file says.
 */
export function fadeOf(file: string, by: number): string {
  const fade = (one: string): string => `-webkit-cross-fade(${one}, ${one}, 1)`;
  // A little less than a whole side: a little more would take one pixel more, and a line.
  const finer = fade(`-webkit-image-set(${file} ${(1 + 1e-6) / by}x)`);
  return by !== 1 && CSS.supports("background-image", finer) ? finer : fade(file);
}

/**
 * How many pixels to make for each one of a file of `w` by `h`: both sides of a copy are whole, or there are lines.
 * `near`: what the screen shows with no zoom. From there it goes by steps of two, so a camera that comes nearer seldom
 * writes it. `need`: what the screen shows now.
 */
export function stepOf(w: number, h: number, near: number, need: number): number {
  const fits = (by: number): boolean =>
    (by <= 1 || w * h * by * by <= MOST) &&
    [w * by, h * by].every((side) => side > 0.9 && Math.abs(side - Math.round(side)) < 1e-6 * side);
  // A product of fractions can be a little above a step.
  const enough = need / 1.01;
  let by = fits(near) ? near : 1;
  while (by < enough && fits(by * 2)) by *= 2;
  while (by / 2 >= enough && fits(by / 2)) by /= 2;
  return by < Math.min(1, enough) ? 1 : by;
}
