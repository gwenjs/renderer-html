import { afterEach, describe, expect, it } from "vitest";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import { htmlElement } from "./support/elements.js";
import { closeSessions, camera, inner, LAYERS, openSession } from "./support/host.js";

afterEach(closeSessions);

describe("renderer-html on the engine:render hook (real engine)", () => {
  it("applies the orthographic camera transform to the world layer after one advance", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    // Before this advance the layer holds the centred origin of the first one, not the camera.
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
  });

  it("scales the world layer by zoom", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(0, 0, 2));
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(2)");
  });

  it("follows the camera on every advance", async () => {
    const { handle, container } = await openSession();
    const cameras = handle.engine.inject("cameraManager");
    await handle.advance(1, 1 / 60);
    cameras.set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    cameras.set("main", camera(0, 0));
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
  });

  it("keeps a world handle at its world position while the layer follows the camera", async () => {
    const { handle, container } = await openSession();
    const service = handle.engine.inject("renderer:html");
    await handle.advance(1, 1 / 60);
    service.allocateHandle("world", "player").syncWorldPosition(200, 150);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    const slot = inner(container, "world").querySelector('[data-gwen-slot="player"]');
    expect(slot instanceof HTMLElement ? slot.style.transform : "").toContain(
      "translate(200px, 150px)",
    );
    expect(inner(container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
  });

  it("flushes the service once per advance: the host stats count the mounted nodes", async () => {
    const { handle } = await openSession();
    const host = handle.engine.inject("layerManager");
    await handle.advance(1, 1 / 60);
    handle.engine.inject("renderer:html").allocateHandle("hud", "label").mount("x");
    expect(host.getStats().renderers["renderer:html"]?.layers["hud"]?.domNodes).toBe(0);
    await handle.advance(1, 1 / 60);
    expect(host.getStats().renderers["renderer:html"]?.layers["hud"]?.domNodes).toBe(1);
  });

  it("two viewports of one engine each keep their own camera zoom and origin through engine:render", async () => {
    const { handle, container } = await openSession({
      layers: { ...LAYERS, world_p2: { order: 20, coordinate: "world", viewportId: "p2" } },
    });
    const cameras = handle.engine.inject("cameraManager");
    await handle.advance(1, 1 / 60);
    handle.engine
      .inject("viewportManager")
      .set("p2", { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    cameras.set("main", camera(100, 75, 2));
    cameras.set("p2", camera(50, 25, 3, true, "p2"));
    await handle.advance(1, 1 / 60);
    const p2Outer = inner(container, "world_p2").parentElement;
    if (!(p2Outer instanceof HTMLElement)) throw new Error("no outer element for world_p2");
    // main: 800 x 600. p2 differs on every axis: 400 x 300 at left 200px, top 150px.
    // Each inner transform is the viewport centre minus the camera at its zoom:
    // main 400 - 100 * 2 = 200 and 300 - 75 * 2 = 150; p2 400 / 2 - 50 * 3 = 50 and 300 / 2 - 25 * 3 = 75.
    expect([
      inner(container, "world").style.transform,
      inner(container, "world_p2").style.transform,
      [p2Outer.style.left, p2Outer.style.top, p2Outer.style.width, p2Outer.style.height],
    ]).toEqual([
      "translate(200px, 150px) scale(2)",
      "translate(50px, 75px) scale(3)",
      ["200px", "150px", "400px", "300px"],
    ]);
  });

  it("keeps world (0,0) at the viewport centre on every render without a camera", async () => {
    const { handle, container } = await openSession();
    await handle.advance(2, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
  });

  it("puts world (0,0) back at the viewport centre when the camera goes inactive", async () => {
    const { handle, container } = await openSession();
    const cameras = handle.engine.inject("cameraManager");
    await handle.advance(1, 1 / 60);
    cameras.set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
    cameras.set("main", camera(100, 75, 1, false));
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
  });

  it("centres the static world layer of a viewport at engine:init, before the first render", async () => {
    const { handle } = await openSession();
    const layer = handle.engine.inject("renderer:html").getLayerElement("world");
    const atInit: string[] = [];
    // Registered after the plugin: runs after its own engine:init hook.
    handle.engine.hooks.hook("engine:init", () => {
      atInit.push(htmlElement(layer.firstElementChild).style.transform);
    });
    await handle.advance(1, 1 / 60);
    expect(atInit).toEqual(["translate(400px, 300px) scale(1)"]);
  });

  it("puts world (0,0) at the viewport centre for a perspective camera", async () => {
    const { handle, container } = await openSession();
    const cameras = handle.engine.inject("cameraManager");
    await handle.advance(1, 1 / 60);
    cameras.set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
    cameras.set("main", {
      ...camera(100, 75),
      projection: { type: "perspective", fov: 1, near: 0.1, far: 100 },
    });
    await handle.advance(1, 1 / 60);
    expect(inner(container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
  });

  it("never touches a screen layer", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(999, 999));
    await handle.advance(1, 1 / 60);
    const hud = container.querySelector('[data-gwen-layer="renderer:html:hud"]');
    expect(hud instanceof HTMLElement ? hud.style.transform : "absent").toBe("");
  });

  it("is mounted by the render host and not by the plugin", async () => {
    const { handle, container } = await openSession();
    expect(container.querySelector('[data-gwen-layer="renderer:html:world"]')).toBeNull();
    await handle.advance(1, 1 / 60);
    expect(container.querySelectorAll("[data-gwen-layer]").length).toBe(2);
  });

  it("after unuse a camera move leaves the transforms unchanged", async () => {
    const { handle, container } = await openSession();
    const cameras = handle.engine.inject("cameraManager");
    await handle.advance(1, 1 / 60);
    cameras.set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    const layer = inner(container, "world");
    await handle.engine.unuse("@gwenjs/renderer-html");
    cameras.set("main", camera(0, 0));
    await handle.advance(2, 1 / 60);
    expect(layer.style.transform).toBe("translate(300px, 225px) scale(1)");
  });

  it("unuse removes the renderer from the layer host and its layers from the root", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    const host = handle.engine.inject("layerManager");
    expect(host.has("renderer:html")).toBe(true);
    await handle.engine.unuse("@gwenjs/renderer-html");
    expect(host.has("renderer:html")).toBe(false);
    expect(container.querySelectorAll("[data-gwen-layer]").length).toBe(0);
  });

  it("two engines keep their own layers and cameras", async () => {
    const a = await openSession();
    const b = await openSession();
    await a.handle.advance(1, 1 / 60);
    await b.handle.advance(1, 1 / 60);
    a.handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await a.handle.advance(1, 1 / 60);
    await b.handle.advance(1, 1 / 60);
    expect(inner(a.container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
    expect(inner(b.container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");
  });

  it("instantiates the layer templates of a viewport added at runtime and removes them with it", async () => {
    const { handle, container } = await openSession({
      layerTemplates: { "hud_{id}": { order: 50 } },
    });
    await handle.advance(1, 1 / 60);
    const viewports = handle.engine.inject("viewportManager");
    viewports.set("p2", { x: 0.5, y: 0, width: 0.5, height: 1 });
    expect(container.querySelector('[data-gwen-layer="renderer:html:hud_p2"]')).not.toBeNull();
    viewports.remove("p2");
    expect(container.querySelector('[data-gwen-layer="renderer:html:hud_p2"]')).toBeNull();
  });

  it("bootstraps the layer templates of the viewport the host registered at init", async () => {
    const { handle, container } = await openSession({
      layerTemplates: { "hud_{id}": { order: 50 } },
    });
    await handle.advance(1, 1 / 60);
    expect(container.querySelector('[data-gwen-layer="renderer:html:hud_main"]')).not.toBeNull();
  });

  it("re-applies the clip region at once when a viewport is resized", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    handle.engine.inject("viewportManager").set("main", { x: 0, y: 0, width: 0.5, height: 1 });
    const outer = container.querySelector('[data-gwen-layer="renderer:html:world"]');
    expect(outer instanceof HTMLElement ? outer.style.width : "").toBe("400px");
  });

  it("keeps the orthographic camera offset on the world layer at once when a viewport is resized", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    handle.engine.inject("viewportManager").set("main", { x: 0, y: 0, width: 0.5, height: 1 });
    expect(inner(container, "world").style.transform).toBe("translate(100px, 225px) scale(1)");
  });

  it("applies the 0,0 camera transform at once when a resized viewport has an inactive or perspective camera", async () => {
    const inactive = await openSession();
    const perspective = await openSession();
    await inactive.handle.advance(1, 1 / 60);
    await perspective.handle.advance(1, 1 / 60);
    inactive.handle.engine.inject("cameraManager").set("main", camera(100, 75, 1, false));
    perspective.handle.engine.inject("cameraManager").set("main", {
      ...camera(100, 75),
      projection: { type: "perspective", fov: 1, near: 0.1, far: 100 },
    });
    await inactive.handle.advance(1, 1 / 60);
    await perspective.handle.advance(1, 1 / 60);
    const region = { x: 0, y: 0, width: 0.5, height: 1 };
    inactive.handle.engine.inject("viewportManager").set("main", region);
    perspective.handle.engine.inject("viewportManager").set("main", region);
    expect([
      inner(inactive.container, "world").style.transform,
      inner(perspective.container, "world").style.transform,
    ]).toEqual(["translate(200px, 300px) scale(1)", "translate(200px, 300px) scale(1)"]);
  });

  it("rejects with a plugin-dependency error naming layerManager without the render host", async () => {
    const { handle } = await openSession({}, false);
    const failure = await handle.engine.use(HTMLRendererPlugin()).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(String(Reflect.get(failure ?? {}, "code"))).toMatch(/^CORE:PLUGIN_DEPENDENCY_/);
    expect(String(Reflect.get(failure ?? {}, "message"))).toContain("layerManager");
  });

  it("moves the world layer from a cameraManager that replaces the host one after the install, and the old one no longer does", async () => {
    const renderer = await openSession();
    const other = await openSession();
    const first = renderer.handle.engine.inject("cameraManager");
    const second = other.handle.engine.inject("cameraManager");
    await renderer.handle.advance(1, 1 / 60);
    renderer.handle.engine.provide("cameraManager", second);
    second.set("main", camera(100, 75));
    await renderer.handle.advance(1, 1 / 60);
    expect(inner(renderer.container, "world").style.transform).toBe(
      "translate(300px, 225px) scale(1)",
    );
    first.set("main", camera(0, 0));
    await renderer.handle.advance(1, 1 / 60);
    expect(inner(renderer.container, "world").style.transform).toBe(
      "translate(300px, 225px) scale(1)",
    );
  });

  it("re-applies the camera offset of a replaced cameraManager at once when a viewport is resized", async () => {
    const renderer = await openSession();
    const other = await openSession();
    const second = other.handle.engine.inject("cameraManager");
    await renderer.handle.advance(1, 1 / 60);
    renderer.handle.engine.inject("cameraManager").set("main", camera(0, 0));
    renderer.handle.engine.provide("cameraManager", second);
    second.set("main", camera(100, 75));
    renderer.handle.engine
      .inject("viewportManager")
      .set("main", { x: 0, y: 0, width: 0.5, height: 1 });
    expect(inner(renderer.container, "world").style.transform).toBe(
      "translate(100px, 225px) scale(1)",
    );
  });
});
