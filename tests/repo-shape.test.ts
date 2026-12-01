import { describe, expect, it } from "vitest";
import { readJson, readText, section } from "./support/repo.js";

const CORE_RANGE = "^1.0.0-alpha.0";

describe("repository shape", () => {
  it("peers the framework packages on their ranges and holds no @gwenjs dependency", () => {
    const manifest = readJson("package.json");
    expect(section(manifest, "dependencies")).toEqual({});
    expect(section(manifest, "peerDependencies")).toEqual({
      "@gwenjs/core": CORE_RANGE,
      "@gwenjs/kit": CORE_RANGE,
      "@gwenjs/renderer-core": CORE_RANGE,
      "@gwenjs/schema": "^0.1.1",
    });
  });

  it("declares the gwen manifest with the provides and requires of the plugin", () => {
    expect(readJson("package.json").gwen).toEqual({
      type: "plugin",
      hookNamespace: "renderer-html",
      provides: ["renderer:html", "renderer-html:extension"],
      requires: {
        services: ["layerManager", "viewportManager", "transform:2d"],
        optional: ["cameraManager"],
      },
    });
  });

  it("exports ./extension and the gwen manifest names the hook namespace renderer-html", () => {
    const manifest = readJson("package.json");
    expect(section(manifest, "exports")["./extension"]).toEqual({
      types: "./dist/extension.d.ts",
      import: "./dist/extension.js",
    });
    expect(section(manifest, "gwen").hookNamespace).toBe("renderer-html");
  });

  it("runs CI on a pull request into any branch and calls the conformance workflow", () => {
    const ci = readText(".github/workflows/ci.yml");
    expect(ci).toMatch(/^\s*pull_request:\s*$/m);
    expect(ci).not.toMatch(/pull_request:\s*\n\s*branches:/);
    expect(ci).toMatch(/branches: \[main, integration\/hooks\]/);
    expect(ci).toMatch(
      /uses: gwenjs\/gwen\/\.github\/workflows\/plugin-conformance\.yml@[0-9a-f]{40}/,
    );
  });

  it("src names no lifecycle method of a plugin object", () => {
    for (const file of ["src/html-plugin.ts", "src/html-renderer-service.ts"]) {
      expect(readText(file), file).not.toMatch(/\bonRender\b|\bonBeforeUpdate\b|\bonAfterUpdate\b/);
    }
  });
});
