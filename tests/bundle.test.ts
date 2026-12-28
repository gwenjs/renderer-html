// @vitest-environment node
// A game that imports this package and uses nothing of it holds none of its code (gwenjs/gwen#2050).
// Real `vite build` of a game, on the built package (`pnpm build` first), resolved like an installed one.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { engineEntryAliases } from "@gwenjs/vite";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { root } from "./support/repo.js";

const games: string[] = [];
afterEach(() => {
  for (const game of games.splice(0)) rmSync(game, { recursive: true, force: true });
});

/** The code of the game whose entry is `source`, built with this package in its `node_modules`. */
async function bundleOf(source: string): Promise<string> {
  const game = mkdtempSync(path.join(tmpdir(), "renderer-html-bundle-"));
  games.push(game);
  mkdirSync(path.join(game, "node_modules/@gwenjs"), { recursive: true });
  symlinkSync(root, path.join(game, "node_modules/@gwenjs/renderer-html"), "dir");
  writeFileSync(path.join(game, "game.js"), source);
  const built = await build({
    root: game,
    configFile: false,
    logLevel: "silent",
    resolve: { alias: engineEntryAliases() },
    build: { write: false, rollupOptions: { input: path.join(game, "game.js") } },
  });
  if (!("output" in built)) throw new Error("one build, one output");
  return built.output.map((file) => (file.type === "chunk" ? file.code : file.fileName)).join("\n");
}

const EMPTY_GAME = 'console.log("empty game");\n';

describe("the bundle of a game", () => {
  it.each([
    ["@gwenjs/renderer-html", "useHTML"],
    ["@gwenjs/renderer-html/extension", "RENDERER_HTML_PLUGIN_NAME"],
    ["@gwenjs/renderer-html/visual", "useBox"],
  ])("an empty game that imports %s and does not use it is the empty game", async (entry, name) => {
    const imported = `import { ${name} } from "${entry}";\n${EMPTY_GAME}`;
    expect(await bundleOf(imported)).toBe(await bundleOf(EMPTY_GAME));
    expect(await bundleOf(`import "${entry}";\n${EMPTY_GAME}`)).toBe(await bundleOf(EMPTY_GAME));
  });

  it("a game that uses useHTML holds the code of the renderer", async () => {
    const used = `import { useHTML } from "@gwenjs/renderer-html";\nconsole.log(useHTML);\n`;
    expect(await bundleOf(used)).toContain("useHTML");
  });
});
