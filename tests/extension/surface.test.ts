import { afterEach, describe, expect, it } from "vitest";
import { RENDERER_HTML_EXTENSION_API, RENDERER_HTML_PLUGIN_NAME } from "../../src/extension.js";
import { HTMLRendererPlugin } from "../../src/html-plugin.js";
import { closeSessions, openSession } from "../support/host.js";
import { adapterExtension, extensionOf, widgetAdapter } from "../support/extension.js";

afterEach(closeSessions);

describe("renderer-html extension surface", () => {
  it("the plugin declares extensionApi 1.0 and provides both service keys", () => {
    const plugin = HTMLRendererPlugin();
    expect(plugin.extensionApi).toEqual({ major: 1, minor: 0 });
    expect(Object.isFrozen(plugin.extensionApi)).toBe(true);
    expect(plugin.provides).toEqual(["renderer:html", "renderer-html:extension"]);
    expect(plugin.name).toBe(RENDERER_HTML_PLUGIN_NAME);
  });

  it("renderer-html provides renderer-html:extension with extensionApi 1.0", async () => {
    const { handle } = await openSession();
    const service = extensionOf(handle.engine);
    expect(service.extensionApi).toEqual({ major: 1, minor: 0 });
    expect(service.extensionApi).toBe(RENDERER_HTML_EXTENSION_API);
    expect(Object.isFrozen(service.extensionApi)).toBe(true);
    expect(service.registrations).toBe(0);
    expect(handle.engine.getStats().plugins).toContain(RENDERER_HTML_PLUGIN_NAME);
  });

  it("an extension built for API 1.0 installs and one built for 1.1 is rejected before its setup", async () => {
    const { handle } = await openSession();
    extensionOf(handle.engine);
    await handle.engine.use(adapterExtension("fx-one", [widgetAdapter("a")]));
    expect(handle.engine.getStats().plugins).toContain("fx-one");
    await expect(
      handle.engine.use(adapterExtension("fx-next", [widgetAdapter("b")], 1)),
    ).rejects.toMatchObject({ code: "CORE:PLUGIN_EXTENSION_API_MISMATCH" });
    expect(handle.engine.getStats().plugins).not.toContain("fx-next");
    expect(extensionOf(handle.engine).registrations).toBe(1);
  });

  it("removing renderer-html while an extension is installed rejects CORE:PLUGIN_IN_USE naming it", async () => {
    const { handle } = await openSession();
    extensionOf(handle.engine);
    await handle.engine.use(adapterExtension("fx-one", [widgetAdapter("a")]));
    await expect(handle.engine.unuse(RENDERER_HTML_PLUGIN_NAME)).rejects.toMatchObject({
      code: "CORE:PLUGIN_IN_USE",
      dependents: ["fx-one"],
    });
    expect(extensionOf(handle.engine).registrations).toBe(1);
  });

  it("layer() returns the declared layers and undefined otherwise", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    const service = extensionOf(handle.engine);
    const world = service.layer("world");
    const hud = service.layer("hud");
    expect(world).toMatchObject({ name: "world", coordinate: "world", viewportId: "main" });
    expect(hud).toMatchObject({ name: "hud", coordinate: "screen", viewportId: "main" });
    expect(world?.element).toBe(
      container.querySelector('[data-gwen-layer="renderer:html:world"]') ?? undefined,
    );
    expect(service.layer("ghost")).toBeUndefined();
    expect(service.layer("world")).toBe(world);
    expect(Object.isFrozen(service.layer("world"))).toBe(true);
  });

  it("a layer without a viewport binding reports an undefined viewportId and the screen space", async () => {
    const { handle } = await openSession({ layers: { plain: { order: 1 } } });
    expect(extensionOf(handle.engine).layer("plain")).toMatchObject({
      name: "plain",
      coordinate: "screen",
      viewportId: undefined,
    });
  });

  it("layerNames() lists the static layers in declaration order and the template layers after them", async () => {
    const { handle } = await openSession({ layerTemplates: { "tpl_{id}": { order: 50 } } });
    const service = extensionOf(handle.engine);
    expect(service.layerNames()).toEqual(["world", "hud"]);
    await handle.advance(1, 1 / 60);
    expect(service.layerNames()).toEqual(["world", "hud", "tpl_main"]);
    handle.engine.inject("viewportManager").remove("main");
    expect(service.layerNames()).toEqual(["world", "hud"]);
  });

  it("allocateHandle mounts into the named layer and rejects an unknown layer with RENDERER:UNKNOWN_LAYER", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    const service = extensionOf(handle.engine);
    service.allocateHandle("hud", "tag").mount("<b>x</b>");
    const slot = container.querySelector(
      '[data-gwen-layer="renderer:html:hud"] [data-gwen-slot="tag"]',
    );
    expect(slot?.innerHTML).toBe("<b>x</b>");
    expect(() => service.allocateHandle("ghost", "tag")).toThrowError(
      expect.objectContaining({ code: "RENDERER:UNKNOWN_LAYER" }),
    );
  });

  it("two engines keep their own service: a registration on one is not seen on the other", async () => {
    const one = await openSession();
    const two = await openSession();
    extensionOf(one.handle.engine);
    await one.handle.engine.use(
      adapterExtension("fx-one", [widgetAdapter("a"), widgetAdapter("b")]),
    );
    expect(extensionOf(one.handle.engine).registrations).toBe(2);
    expect(extensionOf(two.handle.engine).registrations).toBe(0);
    expect(extensionOf(one.handle.engine) === extensionOf(two.handle.engine)).toBe(false);
  });
});
