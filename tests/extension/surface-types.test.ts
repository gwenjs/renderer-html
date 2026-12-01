import path from "node:path";
import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";
import { isRecord, readJson, root } from "../support/repo.js";

const PROBE = path.join(root, "probe-extension.ts");

/** The d.ts that `package.json` `exports[subpath].types` points to. */
function typesOf(subpath: "." | "./extension"): string {
  const entry = readJson("package.json").exports;
  const found = isRecord(entry) ? entry[subpath] : undefined;
  const types = isRecord(found) ? found.types : undefined;
  expect(types, `exports ${subpath} types`).toBe(
    subpath === "." ? "./dist/index.d.ts" : "./dist/extension.d.ts",
  );
  return path.join(root, String(types));
}

/** Diagnostics of `source`, with `@gwenjs/renderer-html` (the root or `/extension`) resolved through `exports` only. */
function diagnosticsOf(source: string, entry: "." | "./extension" = "./extension"): string[] {
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
    types: [],
    skipLibCheck: false,
    paths: { [`@gwenjs/renderer-html${entry.slice(1)}`]: [typesOf(entry)] },
  };
  const host = ts.createCompilerHost(options);
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    name === PROBE
      ? ts.createSourceFile(name, source, languageVersion)
      : original(name, languageVersion, ...rest);
  const exists = host.fileExists.bind(host);
  host.fileExists = (name) => name === PROBE || exists(name);
  const program = ts.createProgram([PROBE], options, host);
  // Only this package's own files: a library check of a dependency is not ours to judge.
  return ts
    .getPreEmitDiagnostics(program)
    .filter((item) => item.file === undefined || !item.file.fileName.includes("/node_modules/"))
    .map((item) => ts.flattenDiagnosticMessageText(item.messageText, "\n"));
}

describe("dist/extension.d.ts alone", () => {
  it("GwenPluginRegistry types the name @gwenjs/renderer-html", () => {
    const source = `
      import type { GwenExtensionRequirement } from "@gwenjs/schema";
      import type {} from "@gwenjs/renderer-html/extension";
      export const requirement: GwenExtensionRequirement = {
        name: "@gwenjs/renderer-html",
        extensionApi: { major: 1, minor: 0 },
      };
    `;
    expect(diagnosticsOf(source)).toEqual([]);
  });

  it("types the service key, the layer view, the adapter registry and the three hooks for an extension author", () => {
    const source = `
      import type { GwenProvides, GwenRuntimeHooks } from "@gwenjs/schema";
      import type { HtmlFrame, HtmlLayerView, RendererHtmlExtensionService } from "@gwenjs/renderer-html/extension";
      export const service: GwenProvides["renderer-html:extension"] = {} as RendererHtmlExtensionService;
      export const count: number = service.contentAdapters.size + service.registrations;
      export const view: HtmlLayerView | undefined = service.layer("main");
      export const frame: Parameters<GwenRuntimeHooks["renderer-html:frame"]>[0] = {} as HtmlFrame;
      export const added: Parameters<GwenRuntimeHooks["renderer-html:layer-added"]>[0] = {} as HtmlLayerView;
      export const removed: Parameters<GwenRuntimeHooks["renderer-html:layer-removed"]>[0] = "name";
    `;
    expect(diagnosticsOf(source)).toEqual([]);
  });

  it("rejects an extension requirement for another major API", () => {
    const source = `
      import type { GwenExtensionRequirement } from "@gwenjs/schema";
      import type {} from "@gwenjs/renderer-html/extension";
      export const requirement: GwenExtensionRequirement = {
        name: "@gwenjs/renderer-html",
        extensionApi: { major: 2, minor: 0 },
      };
    `;
    const [first] = diagnosticsOf(source);
    expect(first).toContain("not assignable");
  });

  it("the root entry alone, with the library check on, sees both provided keys of the plugin", () => {
    const source = `
      import type { HTMLRendererPlugin } from "@gwenjs/renderer-html";
      import type { GwenPluginProvidedKeys } from "@gwenjs/kit/plugin";
      export const key: GwenPluginProvidedKeys<typeof HTMLRendererPlugin> = "renderer-html:extension";
    `;
    expect(diagnosticsOf(source, ".")).toEqual([]);
  });
});
