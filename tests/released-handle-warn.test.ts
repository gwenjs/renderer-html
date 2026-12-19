/**
 * `RENDERER_HTML:HANDLE_RELEASED` (#36): one warning per released handle in dev, none in prod.
 * Vitest runs this file in the project `dev` (`__GWEN_DEV__` true) and `prod` (false).
 */

import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import type { GwenLogEntry } from "@gwenjs/schema";
import { build } from "vite";
import { engineEntryAliases } from "@gwenjs/vite";
import { useHTML } from "../src/composables/use-html.js";
import { closeSessions, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const DEV = typeof __GWEN_DEV__ !== "undefined" ? __GWEN_DEV__ : true;
const CODE = "RENDERER_HTML:HANDLE_RELEASED";

/** A session whose logger delivers every entry to `entries`, the real sink of the engine. */
async function loggedSession(entries: GwenLogEntry[]): Promise<Session> {
  const session = await openSession({}, true, undefined, {
    logger: { providers: [{ handle: (entry) => void entries.push(entry) }], minLevel: "debug" },
  });
  await session.handle.advance(1, 1 / 60);
  return session;
}

const released = (entries: readonly GwenLogEntry[]): GwenLogEntry[] =>
  entries.filter((entry) => entry.message.includes(CODE));

describe(`${CODE} (${DEV ? "dev" : "prod"})`, () => {
  it("3 calls on a released handle give 1 warning in dev, 0 in prod", async () => {
    const entries: GwenLogEntry[] = [];
    const session = await loggedSession(entries);
    const [html, dispose] = session.handle.engine.run(() =>
      withCleanup(() => useHTML("hud", "gone")),
    );
    dispose();
    html.update({ hp: 0 });
    html.mount("<p>x</p>");
    html.setVisible(true);
    const warnings = released(entries);
    expect(warnings.length).toBe(DEV ? 1 : 0);
    if (DEV) {
      expect(warnings[0]?.level).toBe("warn");
      expect(warnings[0]?.message).toBe(
        `[${CODE}] update() on a useHTML handle whose scene, actor or system ended: nothing is drawn. Call useHTML() again in the new scope.`,
      );
      expect(warnings[0]?.payload).toEqual({ layer: "hud", key: "gone" });
    }
  });

  it("two released handles warn once each in dev", async () => {
    const entries: GwenLogEntry[] = [];
    const session = await loggedSession(entries);
    const [pair, dispose] = session.handle.engine.run(() =>
      withCleanup(() => [useHTML("hud", "one"), useHTML("hud", "two")] as const),
    );
    dispose();
    for (const html of pair) {
      html.mount("a");
      html.mount("b");
    }
    expect(released(entries).map((entry) => entry.payload?.key)).toEqual(DEV ? ["one", "two"] : []);
  });

  it.runIf(!DEV)("the prod bundle holds no HANDLE_RELEASED string", async () => {
    const output = await build({
      configFile: false,
      logLevel: "silent",
      resolve: { alias: engineEntryAliases() },
      define: { __GWEN_DEV__: "false" },
      build: {
        write: false,
        minify: true,
        lib: { entry: "src/index.ts", formats: ["es"] },
        rollupOptions: { external: [/^@gwenjs\//, /^#gwen\//] },
      },
    });
    const outputs = Array.isArray(output) ? output : [output];
    const code = outputs
      .flatMap((result) => ("output" in result ? result.output : []))
      .map((chunk) => (chunk.type === "chunk" ? chunk.code : ""))
      .join("\n");
    expect(code).toContain("data-gwen-slot");
    expect(code).not.toContain("HANDLE_RELEASED");
  });
});
