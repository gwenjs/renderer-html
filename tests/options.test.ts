import { RenderHostPlugin } from "@gwenjs/renderer-core";
import { afterEach, describe, expect, it } from "vitest";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

/** The JSON a `gwen.config.ts` section holds: the layer values are not typed by the caller. */
function parsed(json: string): HTMLRendererPluginOptions["layers"] {
  return JSON.parse(json);
}

function paths(options: Partial<HTMLRendererPluginOptions>): string[] {
  return HTMLRendererPlugin(options)
    .validateOptions()
    .map((issue) => issue.path);
}

describe("renderer-html options.validate", () => {
  it("reports an empty layers record on layers and accepts one layer and the defaults", () => {
    expect(paths({ layers: {} })).toEqual(["layers"]);
    expect(paths({ layers: { hud: { order: 0 } } })).toEqual([]);
    expect(paths({})).toEqual([]);
  });

  it("reports a layer order that is not a finite number on layers.<name>.order and on layerTemplates.<key>.order", () => {
    expect(
      paths({
        layers: {
          a: { order: Number.NaN },
          b: { order: Number.POSITIVE_INFINITY },
          c: { order: -5 },
        },
      }),
    ).toEqual(["layers.a.order", "layers.b.order"]);
    expect(
      paths({ layerTemplates: { "hud_{id}": { order: Number.NaN }, "ok_{id}": { order: 0 } } }),
    ).toEqual(["layerTemplates.hud_{id}.order"]);
    expect(paths({ layers: parsed('{"s":{"order":"1"}}') })).toEqual(["layers.s.order"]);
  });

  it("reports a coordinate other than world or screen on layers.<name>.coordinate", () => {
    expect(
      paths({
        layers: parsed(
          '{"a":{"order":1,"coordinate":"depth"},"b":{"order":2,"coordinate":"world"},"c":{"order":3,"coordinate":"screen"},"d":{"order":4}}',
        ),
      }),
    ).toEqual(["layers.a.coordinate"]);
  });

  it("reports a layer template whose key has no {id} placeholder on layerTemplates.<key>", () => {
    expect(paths({ layerTemplates: { hud: { order: 50 }, "world_{id}": { order: 10 } } })).toEqual([
      "layerTemplates.hud",
    ]);
  });

  it("names what was expected and what was received, owned by @gwenjs/renderer-html", () => {
    expect(HTMLRendererPlugin({ layers: {} }).validateOptions()).toEqual([
      {
        path: "layers",
        expected: "at least one layer",
        received: "no layer",
        owner: "@gwenjs/renderer-html",
      },
    ]);
    expect(
      HTMLRendererPlugin({ layers: { hud: { order: Number.NaN } } }).validateOptions(),
    ).toEqual([
      {
        path: "layers.hud.order",
        expected: "a finite number",
        received: "NaN",
        owner: "@gwenjs/renderer-html",
      },
    ]);
  });

  it("makes use() reject CORE:PLUGIN_OPTIONS_INVALID naming layers and install no renderer", async () => {
    const { handle, container } = await openSession({}, false);
    await handle.engine.use(RenderHostPlugin({ container }));
    const failure = await handle.engine.use(HTMLRendererPlugin({ layers: {} })).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(Reflect.get(failure ?? {}, "code")).toBe("CORE:PLUGIN_OPTIONS_INVALID");
    expect(String(Reflect.get(failure ?? {}, "message"))).toContain(
      '"layers" expected at least one layer',
    );
    expect(handle.engine.tryInject("renderer:html")).toBeUndefined();
    expect(handle.engine.inject("layerManager").has("renderer:html")).toBe(false);
  });
});
