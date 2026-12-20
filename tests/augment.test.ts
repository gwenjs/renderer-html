import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readText, root } from "./support/repo.js";

describe("renderer-html augmentation", () => {
  it("declares renderer:html in GwenProvides, in src/augment.ts", () => {
    expect(existsSync(path.join(root, "src/augment.ts")), "src/augment.ts exists").toBe(true);
    const text = readText("src/augment.ts");
    expect(text).toContain('declare module "@gwenjs/schema"');
    expect(text).toMatch(/interface GwenProvides\s*\{[^}]*"renderer:html": HTMLRendererService/);
    // The plugin file loads it, so the plugin and the module typings carry it.
    expect(readText("src/html-plugin.ts")).toContain('import "./augment.js"');
  });

  it("augments no config section: the module options are the argument of its call", () => {
    expect(readText("src/augment.ts")).not.toContain("GwenModuleOptions");
  });

  it("leaves no module augmentation in src/index.ts", () => {
    expect(readText("src/index.ts")).not.toContain("declare module");
  });
});
