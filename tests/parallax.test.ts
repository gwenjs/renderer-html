import { afterEach, describe, expect, it } from "vitest";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { camera, closeSessions, inner, openSession } from "./support/host.js";

afterEach(closeSessions);

const layers = (parallax?: { x: number; y: number }): HTMLRendererPluginOptions["layers"] => ({
  world: { order: 10, coordinate: "world", viewportId: "main", ...(parallax ? { parallax } : {}) },
  hud: { order: 100, viewportId: "main", ...(parallax ? { parallax } : {}) },
});

/** One advance with a camera at (x, y, zoom), then the transform of the inner element of `world`. */
async function transformAt(
  options: Partial<HTMLRendererPluginOptions>,
  x: number,
  y: number,
  zoom = 1,
): Promise<string> {
  const { handle, container } = await openSession(options);
  await handle.advance(1, 1 / 60);
  handle.engine.inject("cameraManager").set("main", camera(x, y, zoom));
  await handle.advance(1, 1 / 60);
  return inner(container, "world").style.transform;
}

describe("renderer-html applies LayerDef.parallax to world layers (real engine)", () => {
  it("a world layer with parallax 0.5 moves half the camera delta", async () => {
    // camera (0,0) gives translate(400px, 300px): a camera at (100, 75) moves it by (50, 37.5), not (100, 75)
    expect(await transformAt({ layers: layers({ x: 0.5, y: 0.5 }) }, 100, 75)).toBe(
      "translate(350px, 262.5px) scale(1)",
    );
  });

  it("parallax applies to its own axis", async () => {
    expect(await transformAt({ layers: layers({ x: 0.5, y: 0 }) }, 100, 75)).toBe(
      "translate(350px, 300px) scale(1)",
    );
  });

  it("parallax 0 keeps the layer still while the camera moves", async () => {
    expect(await transformAt({ layers: layers({ x: 0, y: 0 }) }, 100, 75)).toBe(
      "translate(400px, 300px) scale(1)",
    );
  });

  it("parallax 2 moves the layer twice the camera delta", async () => {
    expect(await transformAt({ layers: layers({ x: 2, y: 2 }) }, 100, 75)).toBe(
      "translate(200px, 150px) scale(1)",
    );
  });

  it("parallax 1 and no parallax move the full camera delta", async () => {
    expect(await transformAt({ layers: layers({ x: 1, y: 1 }) }, 100, 75)).toBe(
      "translate(300px, 225px) scale(1)",
    );
    expect(await transformAt({ layers: layers() }, 100, 75)).toBe(
      "translate(300px, 225px) scale(1)",
    );
  });

  it("zoom divides the parallax offset and still scales the layer by 1 / zoom", async () => {
    expect(await transformAt({ layers: layers({ x: 0.5, y: 0.5 }) }, 100, 75, 2)).toBe(
      "translate(375px, 281.25px) scale(0.5)",
    );
  });

  it("zoom multiplies the parallax offset and scales the layer by zoom", async () => {
    // tx = 400 - 100 * 0.5 * 2 = 300 and ty = 300 - 75 * 0.5 * 2 = 225
    expect(await transformAt({ layers: layers({ x: 0.5, y: 0.5 }) }, 100, 75, 2)).toBe(
      "translate(300px, 225px) scale(2)",
    );
  });

  it("a factor written through the layerManager is read on the next frame, and a later one replaces it", async () => {
    const { handle, container } = await openSession();
    const cameras = handle.engine.inject("cameraManager");
    await handle.advance(1, 1 / 60);
    cameras.set("main", camera(100, 75));
    handle.engine.inject("layerManager").setParallax("world", { x: 0.5, y: 0.5 });
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(350px, 262.5px) scale(1)");
    handle.engine.inject("layerManager").setParallax("world", { x: 0.25, y: 0.25 });
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe(
      "translate(375px, 281.25px) scale(1)",
    );
  });

  it("a screen layer with parallax is never moved", async () => {
    const { handle, container } = await openSession({ layers: layers({ x: 0.5, y: 0.5 }) });
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    const hud = container.querySelector('[data-gwen-layer="renderer:html:hud"]');
    expect(hud instanceof HTMLElement ? hud.style.transform : "absent").toBe("");
  });

  it("a world layer instantiated from a template takes the parallax of its template", async () => {
    const { handle, container } = await openSession({
      layers: { hud: { order: 100, viewportId: "main" } },
      layerTemplates: {
        "bg_{id}": { order: 5, coordinate: "world", parallax: { x: 0.5, y: 0.5 } },
      },
    });
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    expect(inner(container, "bg_main").style.transform).toBe("translate(350px, 262.5px) scale(1)");
  });

  it("a factor set on engine A does not move the layer of engine B", async () => {
    const a = await openSession();
    const b = await openSession();
    for (const session of [a, b]) {
      await session.handle.advance(1, 1 / 60);
      session.handle.engine.inject("cameraManager").set("main", camera(100, 75));
    }
    a.handle.engine.inject("layerManager").setParallax("world", { x: 0.5, y: 0.5 });
    await a.handle.advance(1, 1 / 60);
    await b.handle.advance(1, 1 / 60);
    expect(inner(a.container, "world").style.transform).toBe("translate(350px, 262.5px) scale(1)");
    expect(inner(b.container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
  });
});
