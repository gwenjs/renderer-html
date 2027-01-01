// The examples of the docs build (#56): the code is taken from the pages themselves, EN and FR.
import path from "node:path";
import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";
import { readText, root } from "../support/repo.js";

/** Pages whose fenced blocks marked `ts build` are compiled, and how many each holds. */
const PAGES = [
  { page: "examples/scene-decor.md", blocks: 1 },
  { page: "guide/camera-integration.md", blocks: 4 },
  { page: "guide/getting-started.md", blocks: 2 },
  { page: "api/html-handle.md", blocks: 3 },
  { page: "api/visual.md", blocks: 2 },
  { page: "api/hud.md", blocks: 1 },
  { page: "api/backdrop.md", blocks: 1 },
] as const;
const LANGS = ["docs", "docs/fr"] as const;
const VIRTUAL = path.join(root, "tests/docs/.virtual");
/** `@gwenjs/camera2d` is not a dependency of this repo: its module is typed as any module made by the kit. */
const CAMERA2D = path.join(VIRTUAL, "camera2d-module.d.ts");
const CAMERA2D_SOURCE = `import type { defineGwenModule } from "@gwenjs/kit/module";
declare const camera2d: ReturnType<typeof defineGwenModule>;
export default camera2d;
`;

/** The code of every fenced block marked `ts build` in `file`. */
function buildBlocks(file: string): string[] {
  return [...readText(file).matchAll(/^```ts build\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? "");
}

describe("the examples of the docs build", () => {
  it("every page holds its blocks marked `ts build`, in English and in French", () => {
    for (const lang of LANGS) {
      for (const { page, blocks } of PAGES) {
        expect(buildBlocks(`${lang}/${page}`).length, `${lang}/${page}`).toBe(blocks);
      }
    }
  });

  it("the pages name the cures: globalCss and a link to it, onDisable and onEnable for a pooled element, holdSimulation, a label that does not turn", () => {
    for (const lang of LANGS) {
      expect(readText(`${lang}/guide/getting-started.md`), lang).toContain("globalCss");
      const handle = readText(`${lang}/api/html-handle.md`);
      expect(handle, lang).toContain("onDisable(() => html.setVisible(false))");
      expect(handle, lang).toContain("onEnable(() => html.setVisible(true))");
      expect(handle, lang).toContain("holdSimulation");
      expect(handle, lang).toContain("onRender(() => label.syncWorldPosition(transform.world.x, transform.world.y))");
      expect(readText(`${lang}/examples/scene-decor.md`), lang).toMatch(
        /\]\(\/(fr\/)?guide\/getting-started#(page-margin|marge-de-la-page)\)/,
      );
    }
  });

  it("every block compiles against this package and the framework", () => {
    const sources = new Map<string, string>([[CAMERA2D, CAMERA2D_SOURCE]]);
    for (const lang of LANGS) {
      for (const { page } of PAGES) {
        buildBlocks(`${lang}/${page}`).forEach((code, index) => {
          const name = `${lang.replace("/", "-")}-${page.replace(/[/.]/g, "-")}-${index}.ts`;
          sources.set(path.join(VIRTUAL, name), code);
        });
      }
    }
    // The camera2d shim and the 2 x 10 blocks: a page that loses its blocks fails here too, not by compiling nothing.
    expect(sources.size).toBe(1 + 2 * PAGES.reduce((total, { blocks }) => total + blocks, 0));
    const options: ts.CompilerOptions = {
      strict: true,
      noEmit: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
      types: [],
      skipLibCheck: true,
      paths: {
        "@gwenjs/renderer-html": [path.join(root, "src/index.ts")],
        "@gwenjs/renderer-html/module": [path.join(root, "src/module.ts")],
        "@gwenjs/renderer-html/visual": [path.join(root, "src/visual.ts")],
        "@gwenjs/camera2d/module": [CAMERA2D],
      },
    };
    const host = ts.createCompilerHost(options);
    const { fileExists, readFile, getSourceFile } = host;
    host.fileExists = (file) => sources.has(file) || fileExists(file);
    host.readFile = (file) => sources.get(file) ?? readFile(file);
    host.getSourceFile = (file, languageVersion, onError) => {
      const code = sources.get(file);
      return code === undefined
        ? getSourceFile(file, languageVersion, onError)
        : ts.createSourceFile(file, code, languageVersion);
    };
    const program = ts.createProgram([...sources.keys()], options, host);
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .filter((item) => item.file !== undefined && sources.has(item.file.fileName))
      .map(
        (item) =>
          `${path.basename(item.file?.fileName ?? "")}: ${ts.flattenDiagnosticMessageText(item.messageText, "\n")}`,
      );
    expect(diagnostics).toEqual([]);
  });
});
