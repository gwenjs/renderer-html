import { definePlugin } from "@gwenjs/kit/plugin";
import type { BoxLook, SceneryLook, TilesHandle, TilesLook, ViewportRegion } from "@gwenjs/schema";

export type Camera = readonly [x: number, y: number, zoom: number, turn?: number];

/** What an actor at (30, 20) draws. */
export interface Drawn {
  readonly maps?: readonly TilesLook[];
  readonly scenery?: readonly SceneryLook[];
  readonly box?: BoxLook;
}

/** What the tests drive. */
export interface BackdropLab {
  /** Makes one actor in the scene. The id is for `set` and `remove`. */
  add(drawn: Drawn): Promise<number>;
  set(id: number, map: number, change: Parameters<TilesHandle["set"]>[0]): void;
  remove(id: number): void;
  /** Points the camera of a viewport. */
  look(camera: Camera, viewport?: string): void;
  /** Places the viewports. `undefined`: this one leaves. */
  split(views: Readonly<Record<string, ViewportRegion | undefined>>): void;
  /** Resolves when the last change is on the screen: a renderer blends the camera of two steps. */
  drawn(): Promise<void>;
  errors(): readonly string[];
}

declare global {
  var __backdrops: Partial<BackdropLab>;
}

export default definePlugin(() => ({
  name: "backdrop:lab",
  setup(engine) {
    globalThis.__backdrops = {
      look: ([x, y, zoom, z = 0], viewportId = "main") =>
        engine.inject("cameraManager").set(viewportId, {
          worldTransform: { position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z } },
          projection: { type: "orthographic", zoom, near: -1, far: 1 },
          viewportId,
          active: true,
          priority: 0,
        }),
      split(views) {
        const viewports = engine.inject("viewportManager");
        for (const [id, region] of Object.entries(views))
          if (region) viewports.set(id, region);
          else viewports.remove(id);
      },
    };
  },
}));
