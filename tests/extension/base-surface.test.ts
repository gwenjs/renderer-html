import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runPluginConformance } from "@gwenjs/plugin-conformance/runtime";
import { RenderHostPlugin } from "@gwenjs/renderer-core";
import { describe, expect, it } from "vitest";
import { readText, root } from "../support/repo.js";

describe("renderer-html base surface (RB1)", () => {
  it("the built ./extension entry exports the version, the plugin name and the hooks", async () => {
    expect(existsSync(path.join(root, "dist/extension.js")), "dist/extension.js exists").toBe(true);
    const entry = await import(pathToFileURL(path.join(root, "dist/extension.js")).href);
    expect(Object.keys(entry).sort()).toEqual([
      "RENDERER_HTML_EXTENSION_API",
      "RENDERER_HTML_PLUGIN_NAME",
      "RendererHtmlHooks",
    ]);
    expect(entry.RENDERER_HTML_EXTENSION_API).toEqual({ major: 1, minor: 0 });
    expect(Object.isFrozen(entry.RENDERER_HTML_EXTENSION_API)).toBe(true);
    expect(entry.RENDERER_HTML_PLUGIN_NAME).toBe("@gwenjs/renderer-html");
    expect(Object.keys(entry.RendererHtmlHooks).sort()).toEqual([
      "renderer-html:frame",
      "renderer-html:layer-added",
      "renderer-html:layer-removed",
    ]);
  });

  it("RB1 runs for the built package and finds nothing", async () => {
    const report = await runPluginConformance({
      packageName: "@gwenjs/renderer-html",
      root,
      factories: [{ export: "HTMLRendererPlugin" }],
      frameworkProviders: [() => RenderHostPlugin()],
    });
    expect(report.checks).toContain("base-surface");
    expect(report.findings.map((finding) => `${finding.code} ${finding.message}`)).toEqual([]);
  });

  it("the README names the ./extension entry and every name it exports", () => {
    const readme = readText("README.md");
    for (const name of [
      "./extension",
      "RENDERER_HTML_EXTENSION_API",
      "RENDERER_HTML_PLUGIN_NAME",
      "RendererHtmlHooks",
      "RendererHtmlExtensionService",
      "HtmlLayerView",
      "HtmlFrame",
      "HtmlContentAdapter",
    ]) {
      expect(readme, name).toContain(name);
    }
  });
});
