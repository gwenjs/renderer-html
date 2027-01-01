/**
 * WebKit: no command stops its graphics process. The canvases are emptied, and the WebGL contexts lost, by hand.
 * It proves what the page does then. A real stop was played on a Mac, out of these tests (#158, #159).
 */
import type { Page } from "@playwright/test";

/** Before the page opens: notes every canvas that it asks a context for. */
export const noteCanvases = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const asked = new Map<HTMLCanvasElement, unknown>();
    Reflect.set(globalThis, "__asked", asked);
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = new Proxy(getContext, {
      apply(own, canvas: HTMLCanvasElement, given) {
        const context: unknown = Reflect.apply(own, canvas, given);
        asked.set(canvas, context);
        return context;
      },
    });
  });

/** The browser empties every canvas, and can draw again. */
export const loseCanvases = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const asked: unknown = Reflect.get(globalThis, "__asked");
    if (!(asked instanceof Map)) throw new Error("no canvases");
    const all: [unknown, unknown][] = [...asked];
    const once = (canvas: EventTarget, type: string) => new Promise((done) => canvas.addEventListener(type, done, { once: true }));
    for (const [canvas, context] of all) {
      if (!(canvas instanceof HTMLCanvasElement) || canvas.width === 0) continue;
      if (!(context instanceof WebGLRenderingContext)) {
        canvas.width = Number(canvas.width); // Empties it.
        continue;
      }
      const ext = context.isContextLost() ? null : context.getExtension("WEBGL_lose_context");
      if (!ext) continue;
      const lost = once(canvas, "webglcontextlost");
      ext.loseContext();
      await lost;
      // Inside the event, a context cannot be given back yet.
      await new Promise((done) => setTimeout(done));
      const back = once(canvas, "webglcontextrestored");
      ext.restoreContext();
      await back;
    }
  });
