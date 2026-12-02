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

  // These three tests read the workflow text. They do not prove the GitHub run.
  it("the docs workflow installs without the @gwenjs stack pins", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    const install = "pnpm install --no-frozen-lockfile --ignore-scripts";
    expect(docs).not.toContain("setup-node-pnpm");
    expect(docs).toContain('startswith("@gwenjs/")');
    expect(docs).toContain(install);
    expect(docs.indexOf('startswith("@gwenjs/")')).toBeLessThan(docs.indexOf(install));
    expect(docs.indexOf(install)).toBeLessThan(docs.indexOf("pnpm docs:build"));
  });

  it("the docs workflow builds on pull requests to main and deploys only off them", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    expect(docs).toMatch(/pull_request:\s*\n\s*branches:\s*\[main\]/);
    expect(docs).toContain("if: github.event_name != 'pull_request'");
  });

  it("the docs workflow keeps pull request runs out of the pages concurrency group", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    expect(docs).toContain(
      "group: ${{ github.event_name == 'pull_request' && format('pages-pr-{0}', github.event.number) || 'pages' }}",
    );
  });
});
