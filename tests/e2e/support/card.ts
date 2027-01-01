/** Not to merge. Does the page lose its WebGL context during a test? One small canvas, kept for the whole test. */
import { test } from "@playwright/test";

export function watchCard(): void {
  test.beforeEach(async ({ page }, { title }) => {
    page.on("console", (line) => {
      if (line.text().startsWith("CARD ")) process.stdout.write(`${line.text()} | ${new Date().toISOString()} | ${title}\n`);
    });
    await page.addInitScript(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 16, height: 16 });
      const context = canvas.getContext("webgl");
      context?.clear(context.COLOR_BUFFER_BIT);
      canvas.addEventListener("webglcontextlost", () => console.log("CARD LOST"));
      Reflect.set(globalThis, "__card", canvas);
      console.log(context ? "CARD KEPT" : "CARD NONE");
    });
  });
}
