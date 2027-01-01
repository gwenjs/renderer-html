import * as glue from "@gwenjs/core/wasm/light/factory";
import { forgetPicture, pictureOf, useCameraManager } from "@gwenjs/renderer-core";
import { useActor } from "#gwen/actor";
import { createEngine, useEngine } from "#gwen/core";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { preloadImage } from "#gwen/visual";
import type { AssetRef, ImageLook } from "@gwenjs/renderer-html/visual";
import { handles, Picture, turns } from "../actors/picture.js";

type Scale = number | [x: number, y: number];

interface Images {
  /** Spawns an actor drawn as `look`, and returns what ends it. */
  spawn(name: string, look: ImageLook, at: readonly [number, number], scale?: Scale, rotation?: number): () => void;
  set(name: string, change: Partial<ImageLook>): void;
  /** Turns the actor to `rotation` radians. */
  turn(name: string, rotation: number): void;
  preload(image: AssetRef<"image">): Promise<void>;
  /** The preload of `@gwenjs/assets`: `pictureOf`, and nothing of this renderer. */
  share(image: AssetRef<"image">): Promise<void>;
  /** The release of `@gwenjs/assets`. */
  forget(image: AssetRef<"image">): void;
  /** An orthographic camera at (0, 0), turned by `rotation` radians. */
  camera(zoom: number, rotation?: number, viewportId?: string): void;
  /** Cuts the game in two viewports of one size, `main` and `right`, or gives it back to `main`. */
  cut(two: boolean): void;
  /** The next scene: it draws `/next.png`, which it preloads, or another plugin does, or nobody. */
  go(scene: "ready" | "shared" | "late"): Promise<unknown>;
  /** Pauses the game, and returns what ends the pause. */
  hold(): () => void;
  /** A modal scene with one actor, `over`: the game is paused under it, and it goes on. */
  cover(): Promise<unknown>;
  stop(): unknown;
  /** Another engine in the same page. It draws nothing: it loads files. */
  engine(): Promise<Pick<Images, "preload" | "stop">>;
  /** The codes and the messages told on `engine.errors`. */
  readonly errors: string[];
  /** The message of what each of them comes from. */
  readonly causes: string[];
}

declare global {
  var __images: Images | undefined;
}

export const Level = defineScene("level", () => {
  const engine = useEngine();
  const pictures = useActor(Picture);
  const scenes = useScenes();
  const cameras = useCameraManager();
  const errors: string[] = [];
  const causes: string[] = [];
  engine.errors.on(({ code, message, error }) => {
    errors.push(`${code} ${message}`);
    causes.push(error instanceof Error ? error.message : String(error));
  });
  onEnter(() => {
    globalThis.__images = {
      spawn(name, look, at, scale = 1, rotation = 0) {
        const id = pictures.spawn({ name, look }, { at: [at[0], at[1]], scale, rotation });
        return () => pictures.despawn(id);
      },
      set: (name, change) => handles.get(name)?.set(change),
      turn: (name, rotation) => turns.get(name)?.(rotation),
      preload: (image) => engine.run(() => preloadImage(image)),
      share: (image) => pictureOf(engine, image).ready,
      forget: (image) => forgetPicture(engine, image),
      camera: (zoom, z = 0, viewportId = "main") =>
        cameras.set(viewportId, {
          worldTransform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z } },
          projection: { type: "orthographic", zoom, near: -1, far: 1 },
          viewportId,
          active: true,
          priority: 0,
        }),
      cut(two) {
        const viewports = engine.inject("viewportManager");
        viewports.set("main", { x: 0, y: 0, width: two ? 0.5 : 1, height: 1 });
        if (two) viewports.set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
        else viewports.remove("right");
      },
      go: (scene) => scenes.replace(scene),
      hold: () => engine.time.holdSimulation(),
      cover: () => scenes.push("over"),
      stop: () => engine.stop(),
      engine: async () => {
        const other = await createEngine({ variant: "light", maxEntities: 16, glue });
        return { preload: (image) => other.run(() => preloadImage(image)), stop: () => other.stop() };
      },
      errors,
      causes,
    };
  });
});
