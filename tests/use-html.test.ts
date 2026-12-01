import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "@gwenjs/core";
import { GwenContextError } from "@gwenjs/kit";
import { useHTML } from "../src/composables/use-html.js";
import { closeSessions, openSession } from "./support/host.js";

afterEach(closeSessions);

describe("useHTML (real engine)", () => {
  it("allocates a handle on the named layer", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    const [html] = handle.engine.run(() => withCleanup(() => useHTML("hud", "slot-1")));
    html.mount("<b>hp</b>");
    const slot = container.querySelector(
      '[data-gwen-layer="renderer:html:hud"] [data-gwen-slot="slot-1"]',
    );
    expect(slot?.innerHTML).toBe("<b>hp</b>");
  });

  it("defaults to the first declared layer", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    const [html] = handle.engine.run(() => withCleanup(() => useHTML(undefined, "slot-2")));
    html.mount("x");
    expect(
      container.querySelector('[data-gwen-layer="renderer:html:world"] [data-gwen-slot="slot-2"]'),
    ).not.toBeNull();
  });

  it("unmounts the handle when the cleanup runs", async () => {
    const { handle, container } = await openSession();
    await handle.advance(1, 1 / 60);
    const [html, dispose] = handle.engine.run(() => withCleanup(() => useHTML("hud", "slot-3")));
    html.mount("x");
    dispose();
    expect(container.querySelector('[data-gwen-slot="slot-3"]')).toBeNull();
  });

  it("outside an engine throws a context error that names useHTML", () => {
    expect(() => useHTML("hud", "slot-4")).toThrowError(GwenContextError);
    try {
      useHTML("hud", "slot-4");
    } catch (error) {
      expect(error instanceof GwenContextError ? error.composable : "").toBe("useHTML");
    }
  });
});
