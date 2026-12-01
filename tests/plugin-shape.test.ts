import { describe, expect, it } from "vitest";
import { HTMLRendererPlugin } from "../src/html-plugin.js";

const ALLOWED = ["name", "requires", "setup", "teardown", "onError", "provides", "validateOptions"];

describe("HTMLRendererPlugin shape", () => {
  it("is named @gwenjs/renderer-html and provides renderer:html", () => {
    const plugin = HTMLRendererPlugin();
    expect(plugin.name).toBe("@gwenjs/renderer-html");
    expect(plugin.provides).toEqual(["renderer:html"]);
  });

  it("returns only keys of a GwenPlugin and no lifecycle method", () => {
    const keys = Object.keys(HTMLRendererPlugin());
    expect(keys.filter((key) => !ALLOWED.includes(key))).toEqual([]);
    expect(keys).not.toContain("onRender");
  });

  it("requires layerManager, viewportManager and transform:2d, lists cameraManager as optional and names no plugin", () => {
    expect(HTMLRendererPlugin().requires).toEqual({
      services: ["layerManager", "viewportManager", "transform:2d"],
      optional: ["cameraManager"],
    });
  });
});
