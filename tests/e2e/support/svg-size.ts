/** An SVG that says no size (gwenjs/gwen#2380): drawn whole, with one size. In each browser. */
import { createServer, get } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "../../../src/visual.js";
import { VIEWPORT } from "./pixels.js";
import { seen } from "./svg-data.js";

const GAME = "http://127.0.0.1:4188/";
type Side = readonly [w: number, h: number];

/** Red, lime, blue and yellow: one in each quarter of `w` by `h`. `root`: what the root of the file says. */
function svg(root: string, [w, h]: Side): string {
  const quarters = ["red", "lime", "blue", "yellow"].map((fill, at) => {
    const [x, y] = [(at % 2) * (w / 2), at > 1 ? h / 2 : 0];
    return `<rect x="${x}" y="${y}" width="${w / 2}" height="${h / 2}" fill="${fill}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${quarters.join("")}</svg>`;
}
/** No size, and `letters` drawn large. */
const words = (letters: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><text x="5" y="45" font-size="40">${letters}</text></svg>`;
const FILES: Record<string, string | Buffer> = {
  "/utf8.svg": words("été à"),
  "/latin1.svg": Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?>${words("été à")}`, "latin1"),
  "/plain.svg": words("ete a"),
  "/square.svg": svg('viewBox="0 0 32 32"', [32, 32]),
  "/high.svg": svg('viewBox="0 0 20 40"', [20, 40]),
  "/wide.svg": svg('viewBox="0 0 800 100"', [800, 100]),
  "/percent.svg": svg('width="100%" height="100%" viewBox="0 0 32 32"', [32, 32]),
  "/none.svg": svg("", [300, 150]),
  // 1.6 by 1 is written 2 by 1: the picture fills it all the same.
  "/round.svg": svg('viewBox="0 0 1.6 1"', [1.6, 1]),
  "/sized.svg": svg('width="40" height="20" viewBox="0 0 40 20"', [40, 20]),
  "/zero.svg": svg('width="0" height="20" viewBox="0 0 40 20"', [40, 20]),
  "/slow.svg": svg('viewBox="0 0 32 32"', [32, 32]),
};

/** The four colours in a grid of 4 by 4: the whole file, and four copies of it. */
const WHOLE = "RRLL RRLL BBYY BBYY";
const COPIES = "RLRL BYBY RLRL BYBY";
const RED = "RRRR RRRR RRRR RRRR";

type Case = readonly [look: Omit<ImageLook, "image">, size: string, grid: string];
/** By file. Each look, then its box and its grid on the screen. */
const CASES: Record<string, Readonly<Record<string, Case>>> = {
  "/square.svg": {
    plain: [{}, "32x32", WHOLE],
    larger: [{ w: 40, h: 40 }, "40x40", WHOLE],
    stretched: [{ w: 80, h: 40 }, "80x40", WHOLE],
    repeat: [{ w: 64, h: 64, repeat: [32, 32] }, "64x64", COPIES],
    "corner frame": [{ frame: [0, 0, 16, 16] }, "16x16", RED],
    "middle frame": [{ frame: [8, 8, 16, 16], w: 40, h: 40 }, "40x40", WHOLE],
    "corner frame, repeat": [
      { frame: [0, 0, 16, 16], w: 64, h: 64, repeat: [32, 32] },
      "64x64",
      RED,
    ],
    "middle frame, repeat": [
      { frame: [8, 8, 16, 16], w: 64, h: 64, repeat: [32, 32] },
      "64x64",
      COPIES,
    ],
  },
  "/high.svg": { plain: [{}, "20x40", WHOLE], stretched: [{ w: 80, h: 40 }, "80x40", WHOLE] },
  "/wide.svg": { plain: [{}, "800x100", WHOLE], small: [{ w: 80 }, "80x10", WHOLE] },
  "/percent.svg": {
    plain: [{}, "32x32", WHOLE],
    stretched: [{ w: 80, h: 40 }, "80x40", WHOLE],
    repeat: [{ w: 64, h: 64, repeat: [32, 32] }, "64x64", COPIES],
  },
  "/none.svg": {
    plain: [{}, "300x150", WHOLE],
    stretched: [{ w: 80, h: 80 }, "80x80", WHOLE],
    repeat: [{ w: 300, h: 150, repeat: [150, 75] }, "300x150", COPIES],
  },
  "/round.svg": { stretched: [{ w: 80, h: 40 }, "80x40", WHOLE] },
};
/** The files that say their size: as before. */
const SIZED: Readonly<Record<string, Case>> = {
  plain: [{}, "40x20", WHOLE],
  stretched: [{ w: 80, h: 80 }, "80x80", WHOLE],
  repeat: [{ w: 80, h: 40, repeat: [40, 20] }, "80x40", COPIES],
  frame: [{ frame: [10, 5, 20, 10], w: 40, h: 20 }, "40x20", WHOLE],
};

/** The paths asked to each server, in turn. */
let asked: string[] = [];
let png: Buffer | undefined;
/** The game and the files, at one address with the cache of a real server. */
let near: Server;
/** The same files at another origin. */
let far: Server;
const at = (server: Server): string => {
  const address: AddressInfo | string | null = server.address();
  if (address === null || typeof address === "string") throw new Error("a server with a port");
  return `http://127.0.0.1:${address.port}`;
};

function serve(headers: Record<string, string>): Promise<Server> {
  const server = createServer((request, response) => {
    const path = request.url ?? "/";
    const file = path === "/four.png" ? png : FILES[path];
    if (file === undefined) {
      get(new URL(path, GAME), (from) => {
        response.writeHead(from.statusCode ?? 500, from.headers);
        from.pipe(response);
      });
      return;
    }
    asked.push(path);
    const type = path.endsWith(".png") ? "image/png" : "image/svg+xml";
    const answer = () => response.writeHead(200, { ...headers, "content-type": type }).end(file);
    if (path === "/slow.svg") setTimeout(answer, 300);
    else answer();
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

const frames = (page: Page, count: number) =>
  page.evaluate(async (left) => {
    for (let one = 0; one < left; one += 1)
      await new Promise((done) => requestAnimationFrame(done));
  }, count);

/** What each look of `cases` shows, drawn alone, `wait` frames later. */
async function looks(
  page: Page,
  url: string,
  cases: Readonly<Record<string, Case>>,
  tint?: "#888888",
  wait = 2,
) {
  const image = { kind: "image", key: url, url } as const;
  const shown: Record<string, string> = {};
  await page.evaluate((file) => globalThis.__images?.preload(file), image);
  for (const [name, [look]] of Object.entries(cases)) {
    const full: ImageLook = tint === undefined ? { ...look, image } : { ...look, image, tint };
    const end = await page.evaluateHandle(
      (one) => globalThis.__images?.spawn("one", one, [0, 0]),
      full,
    );
    await frames(page, wait);
    // The screen of a busy machine can be one frame late: it is read again while it is empty.
    await expect.poll(async () => (shown[name] = await seen(page)), name).not.toBe("nothing");
    await end.evaluate((stop) => stop?.());
    await expect(page.locator("[data-gwen-slot]"), `${name} is gone`).toHaveCount(0);
  }
  return shown;
}
const wanted = (cases: Readonly<Record<string, Case>>, tinted = false) =>
  Object.fromEntries(
    Object.entries(cases).map(([name, [, size, grid]]) => [
      name,
      `${size} ${tinted ? grid.toLowerCase() : grid}`,
    ]),
  );

/** The cases, in the browser of the project. */
export function svgSizeTests(): void {
  test.use({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  test.beforeAll(async () => {
    near = await serve({ "cache-control": "no-store" });
    far = await serve({ "cache-control": "no-store", "access-control-allow-origin": "*" });
  });
  test.afterAll(() => {
    for (const server of [near, far]) {
      server.closeAllConnections();
      server.close();
    }
  });

  /** The game, and the PNG of the four colours, which the browser draws. */
  async function open(page: Page): Promise<void> {
    await page.goto(at(near));
    await expect
      .poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs")
      .toBe(true);
    png ??= await page
      .evaluate(() => {
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [40, 20];
        const context = canvas.getContext("2d");
        for (const [each, fill] of ["red", "lime", "blue", "yellow"].entries()) {
          if (context) context.fillStyle = fill;
          context?.fillRect((each % 2) * 20, each > 1 ? 10 : 0, 20, 10);
        }
        return canvas.toDataURL().split(",")[1] ?? "";
      })
      .then((data) => Buffer.from(data, "base64"));
    asked = [];
  }

  for (const density of [1, 2])
    test.describe(`at a density of ${density}`, () => {
      test.use({ deviceScaleFactor: density });

      for (const [file, cases] of Object.entries(CASES))
        test(`${file} is drawn whole, with one size`, async ({ page }) => {
          await open(page);
          expect(await looks(page, file, cases)).toEqual(wanted(cases));
        });

      test("/square.svg with a tint", async ({ page }) => {
        await open(page);
        const cases = CASES["/square.svg"] ?? {};
        // WebKit draws a tint one way, then another for a colour that stays.
        for (const wait of [2, 30])
          expect(await looks(page, "/square.svg", cases, "#888888", wait), `after ${wait} frames`).toEqual(
            wanted(cases, true),
          );
      });
    });

  test("files of another origin", async ({ page }) => {
    await open(page);
    for (const file of ["/square.svg", "/none.svg"]) {
      const cases = CASES[file] ?? {};
      expect(await looks(page, at(far) + file, cases), file).toEqual(wanted(cases));
    }
  });

  test("a file in ISO-8859-1 has the letters of the same one in UTF-8", async ({ page, browserName }) => {
    await open(page);
    const shot = async (url: string): Promise<string> => {
      const image = { kind: "image", key: url, url } as const;
      await page.evaluate((file) => globalThis.__images?.preload(file), image);
      const end = await page.evaluateHandle((file) => globalThis.__images?.spawn("one", { image: file }, [0, 0]), image);
      await frames(page, 2);
      const shown = (await page.screenshot()).toString("base64");
      await end.evaluate((stop) => stop?.());
      await frames(page, 2);
      return shown;
    };
    const utf8 = await shot("/utf8.svg");
    expect(utf8 === (await shot("/plain.svg")), "the accents are drawn").toBe(false);
    // Chromium refuses each SVG that is not in UTF-8, in a plain `<img>` too, before any size is looked at.
    if (browserName === "chromium") await expect(shot("/latin1.svg")).rejects.toThrow("RENDERER:IMAGE_LOAD_FAILED");
    else expect((await shot("/latin1.svg")) === utf8).toBe(true);
  });

  test("a width of 0 is refused, with the reason", async ({ page }) => {
    await open(page);
    const image = { kind: "image", key: "zero", url: "/zero.svg" } as const;
    const refused = await page.evaluate(
      (file) =>
        globalThis.__images?.preload(file).then(
          () => "loaded",
          (error: unknown) =>
            error instanceof Error ? [Reflect.get(error, "code"), error.message].join(" ") : "",
        ),
      image,
    );
    expect(refused).toMatch(/^RENDERER:IMAGE_LOAD_FAILED .*\/zero\.svg.*its size is 0/);
    await page.evaluate(
      (file) => void globalThis.__images?.spawn("zero", { image: file }, [0, 0]),
      image,
    );
    await expect
      .poll(() => page.evaluate(() => globalThis.__images?.causes))
      .toEqual([expect.stringContaining("its size is 0")]);
    expect(await page.evaluate(() => globalThis.__images?.errors)).toEqual([
      expect.stringMatching(/^RENDERER:IMAGE_LOAD_FAILED .*\/zero\.svg/),
    ]);
  });

  test("a PNG and an SVG that say their size: as before, with one request", async ({ page }) => {
    await open(page);
    for (const file of ["/four.png", "/sized.svg"])
      expect(await looks(page, file, SIZED), file).toEqual(wanted(SIZED));
    expect(asked).toEqual(["/four.png", "/sized.svg"]);
  });

  test("a preloaded file is there on the first picture, however slow its server", async ({ page }) => {
    await open(page);
    const image = { kind: "image", key: "slow", url: "/slow.svg" } as const;
    await page.evaluate((file) => globalThis.__images?.preload(file), image);
    const before = asked.length;
    await page.evaluate(
      (file) => void globalThis.__images?.spawn("slow", { image: file }, [0, 0]),
      image,
    );
    await frames(page, 2);
    expect({ shown: await seen(page), more: asked.length - before }).toEqual({
      shown: `32x32 ${WHOLE}`,
      more: 0,
    });
  });
}
