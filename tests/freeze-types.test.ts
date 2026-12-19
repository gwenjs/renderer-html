import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";
import { root } from "./support/repo.js";

/** A consumer file: it imports the core like a game does. */
const CORE = "@gwenjs/core/scene";
const SAMPLE = `
import { defineScene } from "${CORE}";

export const Pause = defineScene("Pause", () => undefined, { overlay: "modal", freezeCoveredUi: true });
`;

/** The diagnostics of SAMPLE, compiled alone or next to the built dist/index.d.ts: code and the text they point at. */
function diagnostics(withRenderer: boolean): string[] {
  const cache = path.join(root, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(path.join(cache, "freeze-types-"));
  try {
    const file = path.join(dir, "scene.ts");
    writeFileSync(file, SAMPLE);
    const rootNames = withRenderer ? [file, path.join(root, "dist/index.d.ts")] : [file];
    const program = ts.createProgram({
      rootNames,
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
      .map((diagnostic) => {
        const start = diagnostic.start ?? 0;
        return `TS${diagnostic.code} at ${SAMPLE.slice(start, start + (diagnostic.length ?? 0))}`;
      });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("freezeCoveredUi typing", () => {
  it("is a type error on defineScene without the renderer's augmentation, and compiles with it", () => {
    expect({ without: diagnostics(false), with: diagnostics(true) }).toEqual({
      without: ["TS2322 at freezeCoveredUi"],
      with: [],
    });
  });

  it("the core never reads the key: no freezeCoveredUi in the JavaScript of @gwenjs/core", () => {
    const dist = path.join(root, "node_modules/@gwenjs/core/dist");
    const hits = readdirSync(dist, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".js"))
      .filter((file) => readFileSync(path.join(dist, file), "utf8").includes("freezeCoveredUi"));
    expect(hits).toEqual([]);
  });
});
