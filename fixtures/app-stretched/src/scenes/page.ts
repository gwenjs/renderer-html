import { HTMLRendererPlugin } from "@gwenjs/renderer-html";
import { BrowserSizeProvider, RENDERER_CONTRACT_VERSION, RenderHostPlugin, ScreenPlugin, StaticSizeProvider } from "@gwenjs/renderer-core";
import type { SurfaceRendererService } from "@gwenjs/renderer-core";
import { defineActor, useActor } from "#gwen/actor";
import { createEngine, withCleanup } from "#gwen/core";
import { defineScene, onEnter } from "#gwen/scene";
import { useImage } from "#gwen/visual";
import type { ImageLook } from "@gwenjs/renderer-html/visual";

/** What the Playwright spec drives. */
export interface StretchedLab {
  /** Puts a box of 16 by 16 at a point of the world of `main`. The camera is at `camera`, with this zoom. */
  show(point: readonly [x: number, y: number], camera: readonly [x: number, y: number], zoom: number): void;
  /** `main` on the left half, `right` on the other one. */
  halves(): void;
  clicks(): number;
  /** The width of the game, in CSS pixels. */
  width(): number;
  /** Puts a renderer with a canvas in the game, or takes it away. */
  canvas(there: boolean): void;
  /** Spawns an actor at (0, 0) drawn as `look`. */
  draw(look: ImageLook): Promise<void>;
}

declare global {
  interface Window {
    stretchedLab?: StretchedLab;
  }
}

/** A renderer that draws nothing on a canvas as wide as the element, with the pixels of the game: as `@gwenjs/renderer-canvas`. */
function canvasRenderer(): SurfaceRendererService {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "width:100%;height:100%";
  return {
    name: "test:canvas",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers: { scene: { order: 0, coordinate: "world" } },
    mount: (container) => void container.append(canvas),
    unmount: () => canvas.remove(),
    resize(width, height, dpr) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    },
    getLayerElement: () => canvas,
    renderViews() {},
  };
}

/**
 * Starts a second game in `#game`, or in `body` with `?body`. `?640x360`: it has this size of its own, whatever its element has.
 * `?late`: it takes the size of its element at the start of the next picture. `?element`: from a provider of the game.
 */
export const Page = defineScene("page", () => {
  onEnter(async () => {
    const container = location.search === "?body" ? document.body : document.getElementById("game");
    if (container === null) throw new Error("no #game in the page");
    const [, width, height] = /^\?(\d+)x(\d+)$/.exec(location.search) ?? [];
    const own = { width: Number(width), height: Number(height), dpr: devicePixelRatio };
    const engine = await createEngine({ variant: "light", maxEntities: 16 });
    await engine.use(RenderHostPlugin({ container }));
    const element = BrowserSizeProvider(container);
    let tell: (() => void) | undefined;
    engine.hooks.hook("engine:tick", () => {
      tell?.();
      tell = undefined;
    });
    const late: typeof element = {
      getSize: () => element.getSize(),
      subscribe: (told) => element.subscribe((...size) => (tell = () => told(...size))),
    };
    const given = { "?late": late, "?element": element }[location.search];
    const sizeProvider = width ? StaticSizeProvider(own) : given;
    await engine.use(ScreenPlugin(sizeProvider ? { sizeProvider } : {}));
    await engine.use(
      HTMLRendererPlugin({
        layers: {
          // Under the other one: until `halves()`, it has no viewport and takes the whole element.
          "world-right": { order: 5, coordinate: "world", viewportId: "right" },
          world: { order: 10, coordinate: "world", viewportId: "main" },
          view: { order: 20, viewportId: "main" },
          "view-right": { order: 20, viewportId: "right" },
          page: { order: 30 },
        },
      }),
    );
    let clicks = 0;
    const box = engine.inject("renderer:html").allocateHandle("world", "box");
    const button = document.createElement("button");
    button.style.cssText = "position:absolute;left:-8px;top:-8px;width:16px;height:16px;padding:0;border:0";
    button.addEventListener("click", () => (clicks += 1));
    box.mount(button);
    for (const [layer, id, top] of [["view", "text", 10], ["page", "title", 40]] as const)
      engine
        .inject("renderer:html")
        .allocateHandle(layer, id)
        .mount(`<p id="${id}" style="position:absolute;margin:0;left:10px;top:${top}px;width:50px;height:20px"></p>`);
    await engine.start();
    window.stretchedLab = {
      show([x, y], [cx, cy], zoom) {
        box.syncWorldPosition(x, y);
        engine.inject("cameraManager").set("main", {
          worldTransform: { position: { x: cx, y: cy, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
          projection: { type: "orthographic", zoom, near: -1, far: 1 },
          viewportId: "main",
          active: true,
          priority: 0,
        });
      },
      halves() {
        const viewports = engine.inject("viewportManager");
        viewports.set("main", { x: 0, y: 0, width: 0.5, height: 1 });
        viewports.set("right", { x: 0.5, y: 0, width: 0.5, height: 1 });
      },
      clicks: () => clicks,
      canvas(there) {
        const renderers = engine.inject("layerManager");
        if (there) renderers.register(canvasRenderer());
        else renderers.unregister("test:canvas");
      },
      width: () => engine.inject("screenService").getOrCreateInfo("main").pixels.width / devicePixelRatio,
      async draw(look) {
        const Picture = defineActor(() => void useImage(look));
        await engine.use(Picture.plugin);
        engine.run(() => withCleanup(() => useActor(Picture).spawn({ at: [0, 0] })));
      },
    };
  });
});
