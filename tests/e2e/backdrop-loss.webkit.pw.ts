/** WebKit: no command stops its graphics process. The canvases are emptied, and the WebGL contexts lost, by hand. */
import { test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { GAME } from "./support/backdrop.js";
import { lossTests } from "./support/backdrop-loss.js";

// The Safari of Playwright has two pixels for one.
test.use({ ...GAME, deviceScaleFactor: 1 });
let page: Page;
test.beforeEach(async ({ page: own }) => {
  page = own;
  await page.addInitScript(() => {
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
});

lossTests(
  async () => page,
  (one) =>
    one.evaluate(async () => {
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
    }),
);
