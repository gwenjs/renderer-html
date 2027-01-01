import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";
import { root } from "./support/repo.js";

const SAMPLE = `
import type { GwenProvides } from "@gwenjs/schema";

export function read(service: GwenProvides["renderer:html"]): void {
  service.allocateHandle("hud", "label");
}
`;

/** The diagnostics of a consumer file compiled in a program whose only package root is dist/<entry>.d.ts. */
function consumerDiagnostics(entry: string): string[] {
  const cache = path.join(root, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(path.join(cache, "consumer-types-"));
  try {
    const file = path.join(dir, "consumer.ts");
    writeFileSync(file, SAMPLE);
    const program = ts.createProgram({
      rootNames: [file, path.join(root, `dist/${entry}.d.ts`)],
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

const KIT = `
import { defineGwenModule } from "@gwenjs/kit/module";
import rendererHtml, { type RendererHtmlModuleOptions } from "@gwenjs/renderer-html/module";

export const options: RendererHtmlModuleOptions = { layers: { hud: { order: 1 } } };
export const make = () => rendererHtml(options);
export default defineGwenModule({ meta: { name: "kit" }, setup() {} });
`;

/** The declarations and the errors of a kit that installs the built package and imports `./module` alone. */
function kitDeclarations(): { errors: string[]; text: string } {
  const kit = mkdtempSync(path.join(tmpdir(), "renderer-html-kit-"));
  try {
    const file = path.join(kit, "kit.ts");
    writeFileSync(file, KIT);
    mkdirSync(path.join(kit, "node_modules/@gwenjs"), { recursive: true });
    symlinkSync(root, path.join(kit, "node_modules/@gwenjs/renderer-html"), "dir");
    // A kit is a module: it has the package that types one.
    symlinkSync(path.join(root, "node_modules/@gwenjs/kit"), path.join(kit, "node_modules/@gwenjs/kit"), "dir");
    const program = ts.createProgram({
      rootNames: [file],
      options: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
        types: [],
        strict: true,
        declaration: true,
        emitDeclarationOnly: true,
        skipLibCheck: true,
      },
    });
    let text = "";
    const { diagnostics } = program.emit(undefined, (_name, content) => {
      text += content;
    });
    const errors = [...ts.getPreEmitDiagnostics(program), ...diagnostics].map((diagnostic) =>
      ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
    );
    return { errors: [...new Set(errors)], text };
  } finally {
    rmSync(kit, { recursive: true, force: true });
  }
}

describe("renderer-html declarations for a consumer", () => {
  it("a kit that imports ./module alone names the options and emits the type of a call that it returns", () => {
    const { errors, text } = kitDeclarations();
    expect(errors).toEqual([]);
    expect(text).toMatch(/make: \(\) => .*RendererHtmlModuleOptions/);
  });

  it.each(["index", "visual", "hud", "backdrop"])("type renderer:html from the built dist/%s.d.ts alone", (entry) => {
    expect(consumerDiagnostics(entry)).toEqual([]);
  });
});
