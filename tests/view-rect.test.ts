/** The place of a layer is the one that gwen gives to its viewport (#99). */
import { afterEach, describe, expect, it } from "vitest";
import { ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import type { ViewportRegion } from "@gwenjs/schema";
import type { HTMLRendererOptions } from "../src/html-renderer-service.js";
import { closeSessions, inner, openSession } from "./support/host.js";

afterEach(closeSessions);

const HALF: ViewportRegion = { x: 0.5, y: 0, width: 0.5, height: 1 };
const LAYERS: HTMLRendererOptions["layers"] = {
  right: { order: 10, coordinate: "world", viewportId: "right" },
  texts: { order: 20, viewportId: "right" },
};

/** `left width` of the element of a layer. */
const placeOf = (container: HTMLElement, layer: string): string => {
  const element = container.querySelector<HTMLElement>(`[data-gwen-layer="renderer:html:${layer}"]`);
  return `${element?.style.left} ${element?.style.width}`;
};

describe("the place of a layer", () => {
  it("in the second half of a page of 401, a layer starts at 201, and world (0, 0) is at its middle", async () => {
    const { handle, container } = await openSession({ layers: LAYERS }, true, undefined, {}, undefined, 401);
    handle.engine.inject("viewportManager").set("right", HALF);
    await handle.advance(1, 1 / 60);
    expect([placeOf(container, "right"), placeOf(container, "texts")]).toEqual(["201px 200px", "201px 200px"]);
    expect(inner(container, "right").style.transform).toBe("translate(100px, 300px) scale(1)");
  });

  it("a layer made from a template has this place when the game is told of it", async () => {
    const layerTemplates = { "world-{id}": { order: 10, coordinate: "world" as const } };
    const { handle, container } = await openSession({ layerTemplates }, true, undefined, {}, undefined, 401);
    await handle.advance(1, 1 / 60);
    const told: string[] = [];
    handle.engine.hooks.hook("renderer-html:layer-added", ({ name }) => {
      told.push(`${name} ${placeOf(container, name)}`);
    });
    handle.engine.inject("viewportManager").set("right", HALF);
    expect(told).toEqual(["world-right 201px 200px"]);
  });

  it("a screen service that did not measure the page yet: the layer takes the region of its viewport", async () => {
    const { handle, container } = await openSession({ layers: LAYERS }, true, undefined, {}, undefined, 401);
    handle.engine.inject("viewportManager").set("right", HALF);
    await handle.advance(1, 1 / 60);
    await handle.engine.unuse("gwen:screen");
    // It measures the page at the start of the engine: too late here.
    await handle.engine.use(ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 401, height: 600 }) }));
    await handle.advance(1, 1 / 60);
    expect(handle.engine.inject("screenService").getOrCreateInfo("right").pixels.width).toBe(0);
    expect([placeOf(container, "right"), placeOf(container, "texts")]).toEqual(["200.5px 200.5px", "200.5px 200.5px"]);
  });
});
