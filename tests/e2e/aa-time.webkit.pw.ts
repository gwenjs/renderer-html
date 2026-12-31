/** Not to merge: where the time of a crowd goes on the CI. */
import { test } from "@playwright/test";
import { open, VIEWPORT } from "./support/tints.js";

test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });

// The file is 1,200 by 1,200, as `white` makes it, or no larger than the parts.
for (const [at, [name, wide, high]] of ([["big", 1200, 1200], ["small", 600, 256], ["big", 1200, 1200], ["small", 600, 256]] as const).entries())
  test(`${at} ${name}`, async ({ page, baseURL }, info) => {
    const marks: string[] = [];
    let from = Date.now();
    const mark = (what: string) => {
      marks.push(`${what} ${Date.now() - from}`);
      from = Date.now();
    };
    await open(page, baseURL);
    mark("open");
    const body = Buffer.from(await page.evaluate(([w, h]) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const context = canvas.getContext("2d");
      if (context) context.fillStyle = "#fff";
      context?.fillRect(0, 0, w, h);
      return canvas.toDataURL().split(",")[1] ?? "";
    }, [wide, high] as const), "base64");
    mark("white");
    await page.route("**/white.png", (route) => route.fulfill({ body, contentType: "image/png" }));
    const image = { kind: "image", key: "white", url: "/white.png" } as const;
    await page.evaluate((file) => globalThis.__images?.preload(file), image);
    mark("load");
    const play = (first: number) => page.evaluate(async ([file, start]) => {
      const tints = ["#ff8800", "#00ff88", "#8800ff", "#88ff00", "#0088ff"] as const;
      const look = (frame: number, i: number) => ({ frame: [(Math.floor((frame + i * 6) / 2) % 16) * 20, 0, 256, 256], tint: tints[i] ?? "#ffffff" }) as const;
      if (start === 0) for (const i of tints.keys()) globalThis.__images?.spawn(`a${i}`, { image: file, w: 40, ...look(0, i) }, [i * 60 - 150, 0]);
      const spent: number[] = [];
      let made = 0;
      const { toBlob } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.toBlob = function (...given) {
        made += 1;
        return toBlob.apply(this, given);
      };
      let last = performance.now();
      for (let frame = start; frame < start + 120; frame += 1) {
        for (const i of tints.keys()) globalThis.__images?.set(`a${i}`, look(frame, i));
        await new Promise(requestAnimationFrame);
        if (frame % 10 === 9) {
          spent.push(Math.round(performance.now() - last));
          last = performance.now();
        }
      }
      HTMLCanvasElement.prototype.toBlob = toBlob;
      return `${spent.join(" ")} (made ${made})`;
    }, [image, first] as const);
    marks.push(`each 10 frames: ${await play(0)}`);
    mark("120 frames");
    marks.push(`then: ${await play(120)}`);
    mark("120 frames");
    console.log(`TIME worker ${info.workerIndex} ${at} ${name} | ${marks.join(" | ")}`);
  });
