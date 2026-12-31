#!/usr/bin/env node
/**
 * Build a game of fixtures/ with the real gwen() plugin, in production mode. Run `pnpm build`
 * first: the game installs the built module, like a game that depends on the package.
 *
 * `node scripts/e2e-fixture.mjs build <fixture> <outDir>`: build only.
 * `node scripts/e2e-fixture.mjs serve <fixture> <port>`: build, then serve on 127.0.0.1 (the
 * Playwright web server).
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, preview } from "vite";

const [mode, fixture, arg] = process.argv.slice(2);
if ((mode !== "build" && mode !== "serve") || fixture === undefined || arg === undefined) {
  console.error("usage: e2e-fixture.mjs build <fixture> <outDir> | serve <fixture> <port>");
  process.exit(2);
}
const root = resolve(import.meta.dirname, "..");
const appRoot = resolve(root, "fixtures", fixture);
const out =
  mode === "build" ? resolve(arg) : mkdtempSync(join(tmpdir(), `renderer-html-${fixture}-`));
// The module is resolved from the app root like an installed package: link this package there.
const link = join(appRoot, "node_modules/@gwenjs/renderer-html");
try {
  mkdirSync(join(appRoot, "node_modules/@gwenjs"), { recursive: true });
  rmSync(link, { force: true });
  symlinkSync(root, link, "dir");
  // The packages a fixture installs, beside this one.
  const kits = join(appRoot, "kits");
  if (existsSync(kits)) cpSync(kits, join(appRoot, "node_modules"), { recursive: true });
  await build({
    root: appRoot,
    configFile: false,
    plugins: gwen(),
    logLevel: "warn",
    mode: "production",
    build: { outDir: out, emptyOutDir: true },
  });
} finally {
  rmSync(join(appRoot, "node_modules"), { recursive: true, force: true });
  rmSync(join(appRoot, ".gwen"), { recursive: true, force: true });
}

if (mode === "serve") {
  const server = await preview({
    root: appRoot,
    configFile: false,
    build: { outDir: out },
    preview: { host: "127.0.0.1", port: Number(arg), strictPort: true },
  });
  // Playwright waits for this line, not for the address: another program can answer there during the build.
  console.log(`serving ${fixture} on ${arg}`);
  const stop = () => {
    server.httpServer.close();
    rmSync(out, { recursive: true, force: true });
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
