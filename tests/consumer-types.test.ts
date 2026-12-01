import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";
import { root } from "./support/repo.js";

const SAMPLE = `
import type { GwenModuleOptions, GwenProvides } from "@gwenjs/schema";

export const config: GwenModuleOptions = { rendererHtml: { layers: { hud: { order: 100 } } } };
export const layers = config.rendererHtml?.layers;

export function read(service: GwenProvides["renderer:html"]): void {
  service.allocateHandle("hud", "label");
}
`;

/** The diagnostics of a consumer file compiled in a program whose only package root is dist/index.d.ts. */
function consumerDiagnostics(): string[] {
  const cache = path.join(root, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(path.join(cache, "consumer-types-"));
  try {
    const file = path.join(dir, "consumer.ts");
    writeFileSync(file, SAMPLE);
    const program = ts.createProgram({
      rootNames: [file, path.join(root, "dist/index.d.ts")],
      options: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
        types: [],
        strict: true,
        noEmit: true,
        skipLibCheck: true,
      },
    });
    return ts
      .getPreEmitDiagnostics(program)
      .filter((diagnostic) => diagnostic.file?.fileName === file)
      .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("renderer-html declarations for a consumer", () => {
  it("type renderer:html and the rendererHtml key from the built dist/index.d.ts alone", () => {
    expect(consumerDiagnostics()).toEqual([]);
  });
});
