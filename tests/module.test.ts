import { describe, expect, it } from "vitest";
import rendererHtml from "../src/module.js";

interface Recorded {
  plugins: unknown[];
  imports: unknown[];
}

async function run(options: { layers: Record<string, { order: number }> }): Promise<Recorded> {
  const recorded: Recorded = { plugins: [], imports: [] };
  const kit = {
    addPlugin: (plugin: unknown) => recorded.plugins.push(plugin),
    addAutoImports: (imports: unknown) => recorded.imports.push(imports),
    addTypeTemplate: () => undefined,
  };
  const setup: unknown = Reflect.get(rendererHtml, "setup");
  if (typeof setup !== "function") throw new TypeError("module has no setup");
  await setup(options, kit);
  return recorded;
}

describe("renderer-html module", () => {
  it("declares the plugin by package and export, with its requires and options, and installs no instance", async () => {
    const options = { layers: { hud: { order: 100 } } };
    const { plugins } = await run(options);
    expect(plugins).toEqual([
      {
        src: "@gwenjs/renderer-html",
        export: "HTMLRendererPlugin",
        name: "@gwenjs/renderer-html",
        requires: {
          services: ["layerManager", "viewportManager", "transform:2d"],
          optional: ["cameraManager", "screenService"],
        },
        provides: ["renderer:html", "renderer-html:extension"],
        options,
      },
    ]);
  });

  it("validates the section of its config key with the issues of the plugin options", () => {
    const validate: unknown = Reflect.get(rendererHtml, "validate");
    expect(typeof validate, "module.validate").toBe("function");
    if (typeof validate !== "function") return;
    expect(validate({ layers: {} })).toEqual([
      {
        path: "layers",
        expected: "at least one layer",
        received: "no layer",
        owner: "@gwenjs/renderer-html",
      },
    ]);
    expect(validate({ layers: { hud: { order: 100 } } })).toEqual([]);
    expect(validate({})).toEqual([]);
  });

  it("implements the contract entries visual, hud and backdrop with the entries of the same name", () => {
    expect(Reflect.get(rendererHtml, "implements")).toEqual({
      visual: "@gwenjs/renderer-html/visual",
      hud: "@gwenjs/renderer-html/hud",
      backdrop: "@gwenjs/renderer-html/backdrop",
    });
  });

  it("declares no layers default: the plugin owns it", () => {
    const defaults: unknown = Reflect.get(rendererHtml, "defaults");
    expect(Reflect.get(Object(defaults), "layers")).toBeUndefined();
  });
});
