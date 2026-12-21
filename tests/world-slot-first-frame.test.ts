// A new world slot is not painted before its first camera transform (#52), DOM level. Real engine (createRealEngine), real render host, real plugin.
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { useHTML } from "../src/composables/use-html.js";
import { camera, closeSessions, inner, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

/**
 * What a paint would show of slot `key` now: "hidden", or "x=<screen x>" (layer translate + world x
 * times the layer scale). Read from the inline styles the renderer writes.
 */
function painted(session: Session, key: string): string {
  const layer = inner(session.container, "world");
  const slot = layer.querySelector(`[data-gwen-slot="${key}"]`);
  if (!(slot instanceof HTMLElement)) return "absent";
  if (slot.style.display === "none" || slot.style.opacity === "0" || slot.style.visibility === "hidden") {
    return "hidden";
  }
  const number = "(-?[0-9.]+)";
  const l = new RegExp(`translate\\(${number}px, [^)]*\\) scale\\(${number}\\)`).exec(layer.style.transform);
  const s = new RegExp(`translate\\(${number}px`).exec(slot.style.transform);
  return `x=${Number(l?.[1]) + Number(s?.[1]) * Number(l?.[2])}`;
}

describe("first frame of a world slot", () => {
  it("a world slot mounted between two renders is hidden or at its camera position until the next render", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    // Frame 1: the title scene, no camera. The world layer is centred on the 800 x 600 screen.
    await session.handle.advance(1, 1 / 60);
    expect(inner(session.container, "world").style.transform).toBe("translate(400px, 300px) scale(1)");

    // The game scene enters after that render. Its camera (400, 300) is projected by its provider in
    // the next engine:after-update, as camera-core does. Its ship is mounted now, at world x 400.
    engine.hooks.hook("engine:after-update", () =>
      engine.inject("cameraManager").set("main", camera(400, 300)),
    );
    const [ship] = engine.run(() => withCleanup(() => useHTML("world", "ship")));
    ship.mount("ship");
    ship.syncWorldPosition(400, 540);

    // What the browser paints before the next render.
    const beforeRender = painted(session, "ship");
    await session.handle.advance(1, 1 / 60);
    expect(painted(session, "ship")).toBe("x=400");
    expect(["hidden", "x=400"]).toContain(beforeRender);
  });

  it("a world slot the game hid before the first render stays hidden after the reveal", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await session.handle.advance(1, 1 / 60);
    const [ship] = engine.run(() => withCleanup(() => useHTML("world", "ship")));
    ship.mount("ship");
    ship.syncWorldPosition(400, 540);
    ship.setVisible(false);
    await session.handle.advance(2, 1 / 60);
    const slot = inner(session.container, "world").querySelector<HTMLElement>('[data-gwen-slot="ship"]');
    expect([slot?.style.display, slot?.style.visibility]).toEqual(["none", ""]);
    ship.setVisible(true);
    expect(painted(session, "ship")).toMatch(/^x=/);
  });

  it("two sessions: each world slot is revealed by its own render only", async () => {
    const a = await openSession();
    const b = await openSession();
    await a.handle.advance(1, 1 / 60);
    await b.handle.advance(1, 1 / 60);
    const [shipA] = a.handle.engine.run(() => withCleanup(() => useHTML("world", "ship")));
    const [shipB] = b.handle.engine.run(() => withCleanup(() => useHTML("world", "ship")));
    shipA.mount("a");
    shipB.mount("b");
    await a.handle.advance(1, 1 / 60);
    expect([painted(a, "ship") === "hidden", painted(b, "ship")]).toEqual([false, "hidden"]);
  });
  it("a screen-layer slot is never hidden by the first-frame reveal", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await session.handle.advance(1, 1 / 60);
    const [hp] = engine.run(() => withCleanup(() => useHTML("hud", "hp")));
    hp.mount("hp");
    const slot = session.container.querySelector<HTMLElement>(
      '[data-gwen-layer="renderer:html:hud"] [data-gwen-slot="hp"]',
    );
    const beforeRender = slot?.style.visibility;
    await session.handle.advance(1, 1 / 60);
    expect([beforeRender, slot?.style.visibility]).toEqual(["", ""]);
  });

  it("a world slot released before its first render is not touched by that render", async () => {
    const session = await openSession();
    const { engine } = session.handle;
    await session.handle.advance(1, 1 / 60);
    const [ship] = engine.run(() => withCleanup(() => useHTML("world", "ship")));
    ship.mount("ship");
    const slot = inner(session.container, "world").querySelector<HTMLElement>('[data-gwen-slot="ship"]');
    ship.unmount();
    await session.handle.advance(1, 1 / 60);
    expect([slot?.isConnected, slot?.style.visibility]).toEqual([false, "hidden"]);
  });
});
