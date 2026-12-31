import { describe, expect, it } from "vitest";
import { readJson, readText, section, sourceFiles } from "./support/repo.js";

const CORE_RANGE = "^1.0.0-alpha.0";

describe("repository shape", () => {
  it("peers the framework packages on their ranges and holds no @gwenjs dependency", () => {
    const manifest = readJson("package.json");
    expect(section(manifest, "dependencies")).toEqual({});
    expect(section(manifest, "peerDependencies")).toEqual({
      "@gwenjs/core": CORE_RANGE,
      "@gwenjs/kit": CORE_RANGE,
      "@gwenjs/renderer-core": CORE_RANGE,
      "@gwenjs/schema": "^1.0.0-alpha.0",
    });
  });

  it("pins @gwenjs/core and @gwenjs/vite as exact dev dependencies and has no imports field", () => {
    const manifest = readJson("package.json");
    const dev = section(manifest, "devDependencies");
    expect(dev["@gwenjs/core"]).toMatch(/^\d+\.\d+\.\d+-integration\.\d+\.g[0-9a-f]+$/);
    expect(dev["@gwenjs/vite"]).toBe(dev["@gwenjs/core"]);
    expect(manifest).not.toHaveProperty("imports");
  });

  it("src and tests import the core only through #gwen entries, the schema, core/testing and core/node", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(["src", "tests", "examples"])) {
      for (const match of readText(file).matchAll(
        /^(?:import|export)\b[^;]*?\bfrom\s+["'](@gwenjs\/core(?:\/[^"']*)?)["']/gm,
      )) {
        const specifier = match[1];
        if (specifier === "@gwenjs/core/testing" || specifier === "@gwenjs/core/node") {
          if (file.startsWith("tests/")) continue;
        }
        offenders.push(`${file}: ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the test config resolves the #gwen entries with engineEntryAliases and inlines renderer-core, plugin-conformance and camera-core", () => {
    const config = readText("vitest.config.ts");
    expect(config).toMatch(/import \{ engineEntryAliases \} from ["']@gwenjs\/vite["']/);
    expect(config).toMatch(/alias:\s*engineEntryAliases\(\)/);
    // renderer-core and camera-core keep #gwen ids in their built files: Vite must load them.
    // plugin-conformance imports the built entry: inlined, that import goes through Vite too.
    expect(config).toMatch(
      /inline:\s*\[["']@gwenjs\/renderer-core["'],\s*["']@gwenjs\/plugin-conformance["'],\s*["']@gwenjs\/camera-core["']\]/,
    );
  });

  it("the editor types of the #gwen entries come from @gwenjs/vite/virtual", () => {
    const types = section(readJson("tsconfig.json"), "compilerOptions").types;
    expect(Array.isArray(types) ? types : []).toContain("@gwenjs/vite/virtual");
  });

  it("declares the gwen manifest with the provides and requires of the plugin", () => {
    expect(readJson("package.json").gwen).toEqual({
      type: "plugin",
      hookNamespace: "renderer-html",
      provides: ["renderer:html", "renderer-html:extension"],
      requires: {
        services: ["layerManager", "viewportManager", "transform:2d"],
        optional: ["cameraManager", "screenService"],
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

  it("finds the gwen stack by commit with latest-run.mjs, never with gh run list", () => {
    const ci = readText(".github/workflows/ci.yml");
    const lookups = ci.match(
      /^ +run: node \.gwen-stack\/scripts\/stack\/latest-run\.mjs --branch "\$GWEN_REF" >> "\$GITHUB_OUTPUT"$/gm,
    );
    expect(ci).not.toContain("gh run list");
    expect(lookups).toHaveLength(1);
    expect(ci.match(/^ +run-id: \$\{\{ steps\.stack-run\.outputs\.run-id \}\}$/gm)).toHaveLength(1);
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

  it("the docs workflow builds on pull requests to main and deploys from main only", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    expect(docs).toMatch(/pull_request:\s*\n\s*branches:\s*\[main\]/);
    expect(docs).toMatch(/^ {2}deploy:\n {4}if: github\.ref == 'refs\/heads\/main'$/m);
    const build = docs.slice(docs.indexOf("  build:\n"), docs.indexOf("  deploy:\n"));
    expect(build).toContain("run: pnpm docs:build");
    expect(build).not.toMatch(/^ {4}if:/m);
  });

  it("the docs workflow keeps pull request runs out of the pages concurrency group", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    expect(docs).toContain(
      "group: ${{ github.event_name == 'pull_request' && format('pages-pr-{0}', github.event.number) || 'pages' }}",
    );
  });

  it("only a push on main of this repository starts a release", () => {
    const release = readText(".github/workflows/release.yml").replace(/\s+/g, " ");
    expect(release).toContain("on: workflow_run:");
    expect(release).toContain("branches: [main]");
    // `branches` reads the name of the head: a branch of a fork can be named main too.
    expect(release).toContain(
      "release-please: name: Release Please runs-on: ubuntu-latest if: >- " +
        "github.event.workflow_run.conclusion == 'success' && " +
        "github.event.workflow_run.event == 'push' && " +
        "github.event.workflow_run.head_repository.full_name == github.repository outputs:",
    );
    // A skipped release job skips the job that needs it.
    expect(release).toContain(
      "publish: name: Publish to npm runs-on: ubuntu-latest needs: release-please if: ${{ needs.release-please.outputs.releases_created == 'true' }} permissions:",
    );
  });
});
