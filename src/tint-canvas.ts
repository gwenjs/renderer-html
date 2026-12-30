/**
 * A part of a picture in a colour, painted in a canvas: the way of a tint in WebKit, which draws a filter
 * at one pixel for each unit of what holds it. Not in Chromium: it samples a canvas another way than a picture.
 */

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
  readonly style: CSSStyleDeclaration;
  /** `false`: the browser gives no canvas, or not the pixels of the file. */
  paint(source: HTMLImageElement, box: Box, rgb: Rgb): boolean;
  /** The actor ends: leaves the pixels of the part. What the canvas shows stays, whatever is painted then. */
  leave(): void;
  /** Takes the canvas off, and gives its memory back now: the browser waits for a collection. */
  drop(): void;
}

/** A canvas and the pixels of its part take 12 bytes for each pixel: 12 MB at most. An iPhone has little memory. */
export const fits = ([, , w, h]: Box): boolean => w > 0 && h > 0 && w * h <= 1024 * 1024;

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
    if (context === null) return undefined;
    context.drawImage(source, -x, -y);
    let mixed: ImageData;
    try {
      mixed = context.getImageData(0, 0, w, h);
    } catch {
      return undefined; // A file that was sent to another origin on its way: its pixels are closed.
    }
    canvas.width = 0;
    part = { key, plain: mixed.data.slice(), mixed, users: 0 };
    known.set(key, part);
  }
  part.users += 1;
  return part;
}

export function tintCanvasIn(el: HTMLElement): TintCanvas {
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  el.append(canvas);
  let shown: HTMLImageElement | undefined;
  let part: Part | undefined;
  let done = "";
  let ended = false;
  const free = (): void => {
    if (part && shown && (part.users -= 1) === 0) parts.get(shown)?.delete(part.key);
    part = undefined;
    done = "";
  };
  return {
    style: canvas.style,
    paint(source, box, rgb) {
      if (ended) return true;
      const now = rgb.join();
      if (part === undefined || source !== shown || part.key !== box.join()) {
        const next = partOf(source, box);
        free();
        [shown, part] = [source, next];
        if (part === undefined) return false;
        [canvas.width, canvas.height] = [box[2], box[3]];
      } else if (now === done) return true;
      const context = canvas.getContext("2d");
      if (context === null) return false;
      const { plain, mixed } = part;
      const { data } = mixed;
      const [r, g, b] = rgb;
      for (let at = 0; at < data.length; at += 4) {
        data[at] = plain[at] * r;
        data[at + 1] = plain[at + 1] * g;
        data[at + 2] = plain[at + 2] * b;
      }
      context.putImageData(mixed, 0, 0);
      done = now;
      return true;
    },
    leave() {
      ended = true;
      free();
    },
    drop() {
      free();
      canvas.width = 0;
      canvas.remove();
    },
  };
}
