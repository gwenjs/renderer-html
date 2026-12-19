/** `htmlFreezeCovered` off (#39): the dev build reports a freezing modal and freezes nothing. */

import { afterEach, expect, it } from "vitest";
import { defineScene, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import type { GwenErrorPayload } from "@gwenjs/schema";
import "../src/html-plugin.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

it("a modal with freezeCoveredUi emits RENDERER_HTML:FEATURE_DISABLED and no layer root gets the class", async () => {
  const session = await openSession({ layers: { hud: { order: 100 } } }, true, undefined, {
    scenes: true,
  });
  await session.handle.advance(1, 1 / 60);
  const seen: GwenErrorPayload[] = [];
  const errors = session.handle.engine.errors;
  const off = errors.on((payload) => seen.push(payload));
  try {
    const Level = defineScene("Level", () => undefined);
    const Pause = defineScene("Pause", () => undefined, {
      overlay: "modal",
      freezeCoveredUi: true,
    });
    await startScenes(
      session.handle.engine,
      (registry) => {
        registry.register(Level);
        registry.register(Pause);
      },
      "Level",
    );
    await session.handle.engine.run(() => useScenes()).push("Pause");
    const reported = seen
      .filter((payload) => payload.code.startsWith("RENDERER_HTML:"))
      .map((payload) => ({ code: payload.code, message: payload.message }));
    expect({
      reported,
      frozen: session.container.querySelectorAll(".gwen-html-frozen").length,
    }).toEqual({
      reported: [
        {
          code: "RENDERER_HTML:FEATURE_DISABLED",
          message:
            '[GWEN] defineScene({ freezeCoveredUi }) needs the build feature "htmlFreezeCovered", which is off in this build. Set features.htmlFreezeCovered = true in gwen.config.ts.\nSee https://gwenjs.github.io/renderer-html/api/errors#renderer-html-feature-disabled (RENDERER_HTML:FEATURE_DISABLED)',
        },
      ],
      frozen: 0,
    });
  } finally {
    off();
  }
});
