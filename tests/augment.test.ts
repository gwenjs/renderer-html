import { existsSync } from "node:fs";
import path from "node:path";
import type { GwenModuleOptions } from "@gwenjs/schema";
import { describe, expect, it } from "vitest";
import { readText, root } from "./support/repo.js";

describe("renderer-html augmentation", () => {
  it("declares renderer:html in GwenProvides and the rendererHtml key in GwenModuleOptions, in src/augment.ts", () => {
    expect(existsSync(path.join(root, "src/augment.ts")), "src/augment.ts exists").toBe(true);
    const text = readText("src/augment.ts");
    expect(text).toContain('declare module "@gwenjs/schema"');
    expect(text).toMatch(/interface GwenProvides\s*\{[^}]*"renderer:html": HTMLRendererService/);
    expect(text).toMatch(
      /interface GwenModuleOptions\s*\{[^}]*rendererHtml\?: RendererHtmlModuleOptions/,
    );
    // The plugin file loads it, so the plugin and the module typings carry it.
    expect(readText("src/html-plugin.ts")).toContain('import "./augment.js"');
    // Typechecked by tsc: the key exists on GwenModuleOptions and takes the module options.
    const options: GwenModuleOptions = { rendererHtml: { layers: { hud: { order: 100 } } } };
    expect(options.rendererHtml?.layers).toEqual({ hud: { order: 100 } });
  });

  it("leaves no module augmentation in src/index.ts", () => {
    expect(readText("src/index.ts")).not.toContain("declare module");
  });
});
