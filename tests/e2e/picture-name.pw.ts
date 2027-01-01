/** The name of a picture in a message (gwen#2380): a `data:` url is as long as its file. Real Chromium. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const PUBLIC = new URL("../../fixtures/app-images/public/", import.meta.url);
const ref = (url: string) => ({ kind: "image", key: url, url }) as const;
/** As long as a real file, and the browser cannot read it. */
const broken = (letter: string) => ref(`data:image/png;base64,${letter.repeat(4000)}`);
const file = (name: string) => {
  const bytes = readFileSync(new URL(name, PUBLIC));
  return ref(`data:image/png;base64,${bytes.toString("base64")}`);
};
/** The short name, with the digits of this file. */
const name = "data:image/png \\(\\d+ characters, [0-9a-f]{6}\\)";

test.beforeEach(async ({ page }) => {
  await page.goto("http://127.0.0.1:4188/");
  await expect.poll(() => page.evaluate(() => globalThis.__images !== undefined), "the game runs").toBe(true);
});

test("useImage names a refused data url short, and two files have two messages", async ({ page }) => {
  await page.evaluate((images) => {
    images.forEach((image, index) => globalThis.__images?.spawn(`${index}`, { image }, [0, 0]));
  }, [broken("A"), broken("B")]);
  const errors = () => page.evaluate(() => globalThis.__images?.errors ?? []);
  await expect.poll(async () => (await errors()).length).toBe(2);
  const told = await errors();
  for (const message of told)
    expect(message).toMatch(new RegExp(`^RENDERER:IMAGE_LOAD_FAILED The picture "${name}" is not drawn\\.$`));
  expect(new Set(told).size, "one message for each file").toBe(2);
});

test("preloadImage names a data url short when its copy for CSS is lost, and another url whole", async ({ page }) => {
  const far = ref("http://cdn.test/wide.png");
  const body = readFileSync(new URL("wide.png", PUBLIC));
  await page.route(far.url, (route) =>
    route.fulfill({ body, contentType: "image/png", headers: { "access-control-allow-origin": "*" } }),
  );
  // The pixels are read with `crossOrigin`, the copy for CSS has none. No server can lose a `data:` url: the browser does.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      return this.crossOrigin === null ? Promise.reject(new Error("lost")) : decode.call(this);
    };
  });
  const told = await page.evaluate(
    (images) =>
      Promise.all(
        images.map((image) =>
          globalThis.__images?.preload(image).then(
            () => "loaded",
            (error: unknown) => String(Reflect.get(Object(error), "message")),
          ),
        ),
      ),
    [file("sheet.png"), file("wide.png"), far],
  );
  const [whole, ...short] = told.reverse();
  for (const message of short) {
    expect(message).toMatch(new RegExp(`The picture "${name}" cannot be loaded\\.`));
    expect(message?.length, "no body of the file").toBeLessThan(300);
  }
  expect(new Set(short).size, "one message for each file").toBe(2);
  expect(whole).toContain(`The picture "${far.url}" cannot be loaded.`);
});
