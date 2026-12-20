import { existsSync } from "node:fs";
import path from "node:path";
import ts from "@typescript/typescript6";
import { CoreErrorCodes } from "@gwenjs/schema";
import { createRealEngine } from "@gwenjs/core/testing";
import type { RealEngineHandle } from "@gwenjs/core/testing";
import type { GwenErrorPayload } from "@gwenjs/schema";
import { createMarkdownRenderer, resolveConfig } from "vitepress";
import { afterEach, describe, expect, it } from "vitest";
import config from "../../docs/.vitepress/config.js";
import { HtmlPulsePlugin } from "../../examples/fx-extension/src/index.js";
import { extensionOf } from "../support/extension.js";
import { closeSessions, openSession } from "../support/host.js";
import { readText, root } from "../support/repo.js";

afterEach(closeSessions);

const EXAMPLE = "examples/fx-extension/src/index.ts";
const GUIDES = ["docs/guide/extending.md", "docs/fr/guide/extending.md"];
const PULSE = "--gwen-fx-pulse";

/** The element of `layer` as the renderer-html extension service reports it. */
function layerElement(handle: RealEngineHandle, layer: string): HTMLElement {
  const view = extensionOf(handle.engine).layer(layer);
  expect(view !== undefined, `layer ${layer}`).toBe(true);
  if (view === undefined) throw new Error("unreachable");
  return view.element;
}

/** Every `link` string found anywhere in a VitePress theme config. */
function linksOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(linksOf);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key === "link" && typeof item === "string" ? [item] : linksOf(item),
  );
}

describe("examples/fx-extension", () => {
  it("the example installs after renderer-html and pulses the layer", async () => {
    const { handle, container } = await openSession();
    const events: GwenErrorPayload[] = [];
    handle.engine.errors.on((event) => {
      events.push(event);
    });
    await handle.engine.use(HtmlPulsePlugin({ layer: "hud", periodFrames: 4 }));
    const hud = layerElement(handle, "hud");
    expect(hud.classList.contains("gwen-fx-pulse")).toBe(true);
    const seen: string[] = [];
    for (let frame = 0; frame < 5; frame++) {
      await handle.advance(1, 1 / 60);
      seen.push(hud.style.getPropertyValue(PULSE));
    }
    expect(seen).toEqual(["0", "0.25", "0.5", "0.75", "0"]);
    expect(container.contains(hud)).toBe(true);
    expect(layerElement(handle, "world").classList.contains("gwen-fx-pulse")).toBe(false);
    expect(events).toEqual([]);
  });

  it("the example alone rejects the plugin dependency error naming the base", async () => {
    const handle = await createRealEngine({ variant: "light", maxEntities: 8 });
    try {
      const failure = await handle.engine.use(HtmlPulsePlugin()).then(
        () => undefined,
        (error: unknown) => error,
      );
      expect(failure).toMatchObject({
        code: CoreErrorCodes.PLUGIN_DEPENDENCY_MISSING,
        missing: [{ kind: "plugin", name: "@gwenjs/renderer-html" }],
      });
      expect(document.querySelector(".gwen-fx-pulse")).toBeNull();
    } finally {
      await handle.dispose();
    }
  });

  it("unuse of the example removes the class and its listener", async () => {
    const { handle } = await openSession();
    await handle.engine.use(HtmlPulsePlugin({ layer: "hud", periodFrames: 4 }));
    const hud = layerElement(handle, "hud");
    await handle.advance(2, 1 / 60);
    expect(hud.style.getPropertyValue(PULSE)).toBe("0.25");
    await handle.engine.unuse("gwen-html-fx");
    expect(hud.classList.contains("gwen-fx-pulse")).toBe(false);
    expect(hud.style.getPropertyValue(PULSE)).toBe("");
    await handle.advance(2, 1 / 60);
    expect(hud.style.getPropertyValue(PULSE)).toBe("");
    expect(layerElement(handle, "hud")).toBe(hud);
  });

  it("the example compiles against the built extension entry and imports no other entry of the base", () => {
    const entry = path.join(root, "dist/extension.d.ts");
    expect(existsSync(entry), "dist/extension.d.ts").toBe(true);
    const file = path.join(root, EXAMPLE);
    const program = ts.createProgram([file], {
      strict: true,
      noEmit: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
      types: [],
      skipLibCheck: true,
      paths: { "@gwenjs/renderer-html/extension": [entry] },
    });
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .filter((item) => item.file?.fileName === file)
      .map((item) => ts.flattenDiagnosticMessageText(item.messageText, "\n"));
    expect(diagnostics).toEqual([]);
    const imports = [...readText(EXAMPLE).matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    expect(imports.sort()).toEqual([
      "@gwenjs/kit/plugin",
      "@gwenjs/renderer-html/extension",
      "@gwenjs/schema",
    ]);
  });

  it("the EN and FR guides include examples/fx-extension/src/index.ts", () => {
    for (const guide of GUIDES) {
      expect(existsSync(path.join(root, guide)), guide).toBe(true);
      expect(readText(guide), guide).toMatch(
        /^<<< @\/\.\.\/examples\/fx-extension\/src\/index\.ts$/m,
      );
    }
    expect(existsSync(path.join(root, EXAMPLE)), EXAMPLE).toBe(true);
  });

  it("the sidebar of both languages lists the extending guide", () => {
    expect(linksOf(config.themeConfig)).toContain("/guide/extending");
    expect(linksOf(config.locales?.["fr"]?.themeConfig)).toContain("/fr/guide/extending");
  });
});

describe("docs render", () => {
  it("VitePress renders the example source into both guides", async () => {
    const resolved = await resolveConfig(path.join(root, "docs"));
    const md = await createMarkdownRenderer(
      resolved.srcDir,
      resolved.markdown,
      resolved.site.base,
      resolved.logger,
    );
    for (const guide of GUIDES) {
      expect(existsSync(path.join(root, guide)), guide).toBe(true);
      const relativePath = guide.replace(/^docs\//, "");
      const html = md.render(readText(guide), {
        path: relativePath,
        relativePath,
        realPath: path.join(root, guide),
      });
      expect(html, guide).toContain("gwen-fx-pulse");
      expect(html, guide).not.toContain("Code snippet path not found");
    }
  });
});
