import { forgetPicture, pictureOf } from "@gwenjs/renderer-core";
import { useActor } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { preloadImage } from "#gwen/visual";
import type { AssetRef, ImageLook } from "@gwenjs/renderer-html/visual";
import { handles, Picture } from "../actors/picture.js";

interface Images {
  /** Spawns an actor drawn as `look`, and returns what ends it. */
  spawn(name: string, look: ImageLook, at: readonly [number, number], scale?: number): () => void;
  set(name: string, change: Partial<ImageLook>): void;
  preload(image: AssetRef<"image">): Promise<void>;
  /** The preload of `@gwenjs/assets`: `pictureOf`, and nothing of this renderer. */
  share(image: AssetRef<"image">): Promise<void>;
  /** The release of `@gwenjs/assets`. */
  forget(image: AssetRef<"image">): void;
  /** The next scene: it draws `/next.png`, which it preloads, or another plugin does, or nobody. */
  go(scene: "ready" | "shared" | "late"): Promise<unknown>;
  stop(): unknown;
  /** The codes and the messages told on `engine.errors`. */
  readonly errors: string[];
}

declare global {
  var __images: Images | undefined;
}

export const Level = defineScene("level", () => {
  const engine = useEngine();
  const pictures = useActor(Picture);
  const scenes = useScenes();
  const errors: string[] = [];
  engine.errors.on(({ code, message }) => void errors.push(`${code} ${message}`));
  onEnter(() => {
    globalThis.__images = {
      spawn(name, look, at, scale = 1) {
        const id = pictures.spawn({ name, look }, { at: [at[0], at[1]], scale });
        return () => pictures.despawn(id);
      },
      set: (name, change) => handles.get(name)?.set(change),
      preload: (image) => engine.run(() => preloadImage(image)),
      share: (image) => pictureOf(engine, image).ready,
      forget: (image) => forgetPicture(engine, image),
      go: (scene) => scenes.replace(scene),
      stop: () => engine.stop(),
      errors,
    };
  });
});
