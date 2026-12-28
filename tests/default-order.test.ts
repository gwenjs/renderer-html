// A game that adds this renderer and one with a canvas, both with no option, starts, and the HTML is
// over the scene. Real engine and real render host; the canvas renderer is made here (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { defineActor, useActor } from "#gwen/actor";
import { definePlugin } from "@gwenjs/kit/plugin";
import { RENDERER_CONTRACT_VERSION, RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import type { SurfaceRendererService } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import { useBox } from "../src/visual.js";
import { closeSessions, openSession, painted } from "./support/host.js";

afterEach(closeSessions);

/** A renderer that draws the scene in a canvas on one layer of order 0, the default of the official one. */
function canvasRenderer(): SurfaceRendererService {
  const canvas = document.createElement("canvas");
  return {
    name: "renderer:canvas",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers: { scene: { order: 0, coordinate: "world" } },
    mount: (container) => void container.append(canvas),
    unmount: () => canvas.remove(),
    resize: () => {},
    getLayerElement: () => canvas,
    setStatsCollector: () => {},
    renderViews: () => {},
  };
}

const CanvasPlugin = definePlugin(() => ({
  name: "test:canvas",
  requires: { services: ["layerManager"] },
  setup: (engine) => engine.inject("layerManager").register(canvasRenderer()),
}));

describe.each([
  ["before", [CanvasPlugin, HTMLRendererPlugin]],
  ["after", [HTMLRendererPlugin, CanvasPlugin]],
] as const)("a canvas renderer at order 0, added %s this one with no option", (_when, plugins) => {
  it("starts, with the boxes over the scene and the default layer over the boxes", async () => {
    const session = await openSession({}, false);
    const { engine } = session.handle;
    await engine.use(RenderHostPlugin({ container: session.container }));
    await engine.use(ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 800, height: 600 }) }));
    for (const plugin of plugins) await expect(engine.use(plugin())).resolves.toBeUndefined();
    await session.handle.advance(1, 1 / 60);
    expect(painted(session)).toEqual(["renderer:canvas:scene", "main"]);
    const main = session.container.querySelector<HTMLElement>('[data-gwen-layer$=":main"]');
    expect(main?.style.zIndex, "the documented default").toBe("1");

    const Box = defineActor(() => void useBox({ w: 10, h: 10, color: "#f00" }));
    await engine.use(Box.plugin);
    engine.run(() => withCleanup(() => useActor(Box).spawn({ at: [0, 0] })));
    await session.handle.advance(1, 1 / 60);
    expect(painted(session)).toEqual(["renderer:canvas:scene", "gwen:visual", "main"]);
  });
});
