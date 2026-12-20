import type { GwenErrorPayload } from "@gwenjs/schema";
import { afterEach, describe, expect, it } from "vitest";
import type { HtmlFrame, HtmlLayerView } from "../../src/extension.js";
import { camera, closeSessions, inner, openSession } from "../support/host.js";
import { extensionOf, frameExtension } from "../support/extension.js";

afterEach(closeSessions);

describe("renderer-html extension hooks", () => {
  it("renderer-html:frame fires once per render after flush", async () => {
    const { handle } = await openSession();
    const host = handle.engine.inject("layerManager");
    const seen: number[] = [];
    handle.engine.hooks.hook("renderer-html:frame", () => {
      seen.push(host.getStats().renderers["renderer:html"]?.layers["hud"]?.domNodes ?? -1);
    });
    await handle.advance(1, 1 / 60);
    handle.engine.inject("renderer:html").allocateHandle("hud", "label").mount("x");
    await handle.advance(1, 1 / 60);
    await handle.advance(1, 1 / 60);
    expect(seen).toEqual([0, 1, 1]);
  });

  it("renderer-html:frame fires after the camera transform of the same render", async () => {
    const { handle, container } = await openSession();
    const seen: string[] = [];
    handle.engine.hooks.hook("renderer-html:frame", () => {
      seen.push(inner(container, "world").style.transform);
    });
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    expect(seen).toEqual(["translate(400px, 300px) scale(1)", "translate(300px, 225px) scale(1)"]);
  });

  it("renderer-html:frame fires on a render without a camera", async () => {
    const { handle } = await openSession();
    const frames: HtmlFrame[] = [];
    handle.engine.hooks.hook("renderer-html:frame", (frame) => {
      frames.push(frame);
    });
    await handle.advance(3, 1 / 60);
    expect(frames.length).toBe(3);
  });

  it("renderer-html:frame carries the engine frameCount, one more at each render", async () => {
    const { handle } = await openSession();
    const seen: Array<{ frame: number; engine: number }> = [];
    handle.engine.hooks.hook("renderer-html:frame", (frame) => {
      seen.push({ frame: frame.frameCount, engine: handle.engine.frameCount });
    });
    await handle.advance(3, 1 / 60);
    expect(seen.map((entry) => entry.frame)).toEqual(seen.map((entry) => entry.engine));
    expect(seen.length).toBe(3);
    const [first = 0, second = 0, third = 0] = seen.map((entry) => entry.frame);
    expect([second - first, third - second]).toEqual([1, 1]);
  });

  it("renderer-html:frame reaches an extension listener and stops once the extension is removed", async () => {
    const { handle } = await openSession();
    extensionOf(handle.engine);
    const frames: number[] = [];
    await handle.engine.use(
      frameExtension("fx-frames", (frame) => {
        frames.push(frame.frameCount);
      }),
    );
    await handle.advance(2, 1 / 60);
    expect(frames.length).toBe(2);
    await handle.engine.unuse("fx-frames");
    await handle.advance(2, 1 / 60);
    expect(frames.length).toBe(2);
  });

  it("a throwing renderer-html:frame listener of an extension is reported and the next render still runs", async () => {
    const { handle, container } = await openSession();
    extensionOf(handle.engine);
    const events: GwenErrorPayload[] = [];
    handle.engine.errors.on((event) => {
      events.push(event);
    });
    const calls: number[] = [];
    await handle.engine.use(
      frameExtension("fx-throw", (frame) => {
        calls.push(frame.frameCount);
        throw new Error("boom");
      }),
    );
    const after: number[] = [];
    handle.engine.hooks.hook("renderer-html:frame", (frame) => {
      after.push(frame.frameCount);
    });
    await handle.advance(1, 1 / 60);
    handle.engine.inject("cameraManager").set("main", camera(100, 75));
    await handle.advance(1, 1 / 60);
    expect(calls.length).toBeGreaterThan(0);
    expect(events.some((event) => event.target?.name === "fx-throw")).toBe(true);
    expect(after.length).toBe(2);
    expect(inner(container, "world").style.transform).toBe("translate(300px, 225px) scale(1)");
  });

  it("renderer-html:layer-added fires with the layer view when a viewport adds a template layer", async () => {
    const { handle, container } = await openSession({
      layerTemplates: { "hud_{id}": { order: 50 } },
    });
    const added: HtmlLayerView[] = [];
    handle.engine.hooks.hook("renderer-html:layer-added", (layer) => {
      added.push(layer);
    });
    await handle.advance(1, 1 / 60);
    added.length = 0;
    handle.engine.inject("viewportManager").set("p2", { x: 0.5, y: 0, width: 0.5, height: 1 });
    expect(added.map((layer) => layer.name)).toEqual(["hud_p2"]);
    expect(added[0]).toMatchObject({ coordinate: "screen", viewportId: "p2" });
    expect(added[0]?.element).toBe(
      container.querySelector('[data-gwen-layer="renderer:html:hud_p2"]') ?? undefined,
    );
    expect(extensionOf(handle.engine).layer("hud_p2")).toBe(added[0]);
  });

  it("renderer-html:layer-added fires for the template layers of the bootstrap viewport and never for a static layer", async () => {
    const { handle } = await openSession({ layerTemplates: { "hud_{id}": { order: 50 } } });
    const added: string[] = [];
    handle.engine.hooks.hook("renderer-html:layer-added", (layer) => {
      added.push(layer.name);
    });
    await handle.advance(1, 1 / 60);
    expect(added).toEqual(["hud_main"]);
  });

  it("renderer-html:layer-removed fires with the layer name when the viewport is removed", async () => {
    const { handle } = await openSession({ layerTemplates: { "hud_{id}": { order: 50 } } });
    await handle.advance(1, 1 / 60);
    const removed: string[] = [];
    handle.engine.hooks.hook("renderer-html:layer-removed", (name) => {
      removed.push(name);
    });
    const viewports = handle.engine.inject("viewportManager");
    viewports.set("p2", { x: 0.5, y: 0, width: 0.5, height: 1 });
    viewports.remove("p2");
    expect(removed).toEqual(["hud_p2"]);
  });
});
