/** When the layers take a new ratio of the page to the game (#101). What a browser lays out is in tests/e2e/stretched.pw.ts. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRealEngine } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import { RENDERER_HTML_PLUGIN_NAME } from "../src/extension.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import { camera, inner, LAYERS, turned } from "./support/host.js";

const STEP = 1 / 60;
const NORMAL = "translate(400px, 300px) scale(1)";
const after: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of after.splice(0).reverse()) await end();
  vi.unstubAllGlobals();
});

/** A real engine with a game of 800 by 600, in an element that keeps this size. */
async function open() {
  const handle = await createRealEngine({ variant: "light", maxEntities: 16, debug: true });
  const container = document.createElement("div");
  // happy-dom lays nothing out.
  Object.defineProperties(container, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  document.body.append(container);
  after.push(() => container.remove(), () => handle.dispose());
  const size = MockSizeProvider({ width: 800, height: 600 });
  await handle.engine.use(RenderHostPlugin({ container }));
  await handle.engine.use(ScreenPlugin({ sizeProvider: size }));
  await handle.engine.use(HTMLRendererPlugin({ layers: LAYERS }));
  await handle.advance(1, STEP);
  return { ...handle, container, size, transform: () => inner(container, "world").style.transform };
}

describe("a new ratio of the page to the game", () => {
  it("is on the layers as soon as the game is told of its new size, with no picture between", async () => {
    const { size, transform } = await open();
    expect(transform()).toBe(NORMAL);
    size.emit(400, 300);
    expect(transform()).toBe("scale(2, 2) translate(200px, 150px) scale(1)");
    size.emit(800, 600);
    expect(transform()).toBe(NORMAL);
  });

  it("is outside the turn of the camera: the picture of the game turns, then the page stretches it", async () => {
    const { advance, engine, size, transform } = await open();
    engine.inject("cameraManager").set("main", turned(camera(10, 20), 0.5));
    await advance(3, STEP);
    size.emit(400, 600);
    expect(transform()).toBe(
      "scale(2, 1) translate(200px, 300px) rotate(-0.5rad) scale(1) translate(-10px, -20px)",
    );
  });

  it("does not show a new slot before its first picture", async () => {
    const { advance, container, engine, size } = await open();
    engine.inject("renderer:html").allocateHandle("world", "late").mount("late");
    const slot = container.querySelector<HTMLElement>('[data-gwen-slot="late"]');
    size.emit(400, 300);
    expect(slot?.style.visibility).toBe("hidden");
    await advance(1, STEP);
    expect(slot?.style.visibility).toBe("");
  });

  it("is on the layers of a renderer that comes after the start", async () => {
    const { advance, engine, size, transform } = await open();
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    size.emit(400, 300);
    await engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    await advance(1, STEP);
    expect(transform()).toBe("scale(2, 2) translate(200px, 150px) scale(1)");
  });

  it("is not looked for any more once the renderer is gone", async () => {
    const live = new Set<object>();
    vi.stubGlobal("ResizeObserver", class {
      observe = () => live.add(this);
      disconnect = () => live.delete(this);
    });
    const { engine } = await open();
    expect(live.size).toBeGreaterThan(0);
    await engine.unuse(RENDERER_HTML_PLUGIN_NAME);
    expect(live.size).toBe(0);
  });
});
