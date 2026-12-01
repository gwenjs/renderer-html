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
        requires: { services: ["layerManager", "viewportManager"], optional: ["cameraManager"] },
        provides: ["renderer:html"],
        options,
      },
    ]);
  });
});
