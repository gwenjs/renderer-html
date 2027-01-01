/** @file The load of a picture, one for all who ask it in an engine, and the address that CSS paints. */

import { createEngineLocal } from "#gwen/core";
import type { useEngine } from "#gwen/core";
import { getPictureName, pictureOf, RendererErrorCodes } from "@gwenjs/renderer-core";
import type { Picture } from "@gwenjs/renderer-core";
import { GwenError } from "@gwenjs/schema";
import type { ImageLook } from "@gwenjs/schema";
import { addresses } from "./picture.js";

type Engine = ReturnType<typeof useEngine>;

/** One load of a file, for all who ask it. */
export interface Load {
  readonly ready: Promise<void>;
  /** There when CSS can paint the file at once. */
  source?: HTMLImageElement;
  /**
   * What CSS paints, held for it, when it is not `source`: the browser keeps a file of another origin twice, with its
   * pixels and without, and an SVG in a `data:` url gets a short address.
   */
  plain?: HTMLImageElement;
  /** Its failure is on `engine.errors`: ten actors that show one file give one error. */
  told?: true;
}
const loads = new WeakMap<Picture, Load>();

/** The addresses that an engine made and did not free. */
interface Made {
  readonly urls: Set<string>;
  stopped?: true;
}
const free = ({ urls }: Made, url: string): void => {
  if (urls.delete(url)) URL.revokeObjectURL(url);
};
const addressesOf = /* @__PURE__ */ createEngineLocal(
  (): Made => ({ urls: new Set() }),
  (made) => {
    made.stopped = true;
    for (const url of made.urls) free(made, url);
  },
);
/**
 * Frees an address once nothing draws the file and the engine has forgotten it. The held value is data, not a closure: in
 * Firefox, a closure would keep the image alive.
 */
const ended = new FinalizationRegistry<[made: Made, url: string]>((held) => free(...held));

/** The bytes in the `data:` url of an SVG, whatever their encoding, with the type that the url gives. */
function fileIn(url: string): Blob {
  const comma = url.indexOf(",");
  const [type = "", base64] = url.slice(5, comma).split(/(;\s*base64)$/i);
  const body = url.slice(comma + 1);
  const text = base64 ? atob(decodeURIComponent(body)) : body;
  const bytes = new Uint8Array(text.length);
  let size = 0;
  // A loop, not a `replace`, some three times slower: a large file must not hold the game for long.
  for (let at = 0; at < text.length; at += 1) {
    const hex = !base64 && text[at] === "%" ? text.slice(at + 1, at + 3) : "";
    // The browser writes a url in ASCII. A `%` that starts no escape stays, as it keeps it.
    const escaped = /^[\da-f]{2}$/i.test(hex);
    bytes[size] = escaped ? Number.parseInt(hex, 16) : text.charCodeAt(at);
    size += 1;
    if (escaped) at += 2;
  }
  return new Blob([bytes.subarray(0, size)], { type });
}

/**
 * The SVG of a `data:` url at a short address: each element that shows it would copy its whole text, at each `set`.
 * Undefined when it cannot be made, as when the page refuses `blob:`. Only for CSS: a browser can refuse to give back
 * the pixels of an SVG at such an address.
 */
async function shorten(src: string, made: Made): Promise<HTMLImageElement | undefined> {
  const [data = "", ...hash] = src.split(/(?=#)/);
  let url = "";
  try {
    url = URL.createObjectURL(fileIn(data));
    made.urls.add(url);
    const image = new Image();
    image.src = url + hash.join("");
    await image.decode();
    ended.register(image, [made, url]);
    return image;
  } catch {
    free(made, url);
    return undefined;
  }
}

export function loadOf(engine: Engine, image: ImageLook["image"]): Load {
  const picture = pictureOf(engine, image);
  const known = loads.get(picture);
  if (known !== undefined) return known;
  const made = addressesOf.get(engine);
  const finish = async (): Promise<void> => {
    await picture.ready;
    const { source } = picture;
    if (source && /^data:image\/svg\+xml[;,]/i.test(source.src)) {
      if (!made.stopped) load.plain = await shorten(source.src, made);
      addresses.set(source, (load.plain ?? source).src);
    } else if (source?.crossOrigin) {
      load.plain = new Image();
      load.plain.src = image.url;
      await load.plain.decode().catch((cause: unknown) => {
        // The next one who asks tries again.
        loads.delete(picture);
        const message = `The picture "${getPictureName(image)}" cannot be loaded.`;
        throw new GwenError(RendererErrorCodes.IMAGE_LOAD_FAILED, message, { cause });
      });
    }
    load.source = source;
  };
  const load: Load = { ready: finish() };
  loads.set(picture, load);
  return load;
}
