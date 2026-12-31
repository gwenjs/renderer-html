/** In WebKit, the pictures drawn with fewer pixels than their file has: the change of way, and the files of a tint (#91). */
import { expect, test } from "@playwright/test";
import { BIG, change, clock, colours, counted, filesOf, filtered, known, ORANGE, OVER, settle, SOLID, spawn, start, VIEWPORT, warm, white } from "./support/tints.js";

test.describe("on a dense screen", () => {
  test.use({ deviceScaleFactor: 2, viewport: VIEWPORT });
  test.beforeAll(({ browser, baseURL }) => warm(browser, baseURL));
  test.beforeEach(({ page, baseURL }) => start(page, baseURL));

  test("no picture is empty or has the old colour when a zoom makes it smaller than its file, then larger", async ({ page }) => {
    // A large part takes time to be decoded.
    const look = { image: await white(page), frame: [100, 100, 1000, 1000], w: 1000 } as const;
    // The middle of the picture, at each zoom: the camera is between two of them for some frames.
    const middle = async () => (await page.screenshot({ clip: { x: 238, y: 178, width: 4, height: 4 } })).toString("base64");
    await spawn(page, look);
    await settle(page);
    const none = await middle();
    const tints = ["#ff0000", "#00ff00", "#0000ff"] as const;
    for (const [at, zoom] of [1, 0.3, 0.16, 0.6, 0.17, 0.3, 0.1, 1, 0.12, 0.6].entries()) {
      const tint = tints[at % 3] ?? ORANGE;
      await page.evaluate(async ([much, to]) => {
        globalThis.__images?.camera(much);
        globalThis.__images?.set("hero", { tint: to });
        await new Promise(requestAnimationFrame);
      }, [zoom, tint] as const);
      for (let time = 0; time < 4; time += 1) await colours(page, await middle(), none, tint, 0);
    }
  });

  // WebKit then draws all the pictures of the page in low quality, until none is painted for half a second.
  test("a picture stays smooth while another one of the page changes of size", async ({ page }) => {
    const look = { ...SOLID, w: 9 };
    const clip = { x: 200, y: 140, width: 80, height: 80 };
    const part = async () => (await page.screenshot({ clip })).toString("base64");
    await spawn(page, look);
    await settle(page);
    const none = await part();
    const files = await filesOf(page);
    await page.evaluate(async (url) => {
      const other = Object.assign(new Image(), { src: url });
      other.style.cssText = "position:fixed;left:0;top:0";
      await other.decode();
      document.body.append(other);
      const slot = document.querySelector<HTMLElement>("[data-gwen-slot]");
      let frame = 0;
      const next = () => {
        other.style.width = `${20 + (frame % 9)}px`;
        // The picture is painted again, the same.
        if (slot) slot.style.outline = `1px solid rgba(0, 0, 0, ${(frame % 2) / 100})`;
        frame += 1;
        requestAnimationFrame(next);
      };
      next();
    }, SOLID.image.url);
    for (const tint of [undefined, ORANGE] as const) {
      await change(page, { tint });
      await files.evaluate(({ ready }) => ready());
      // 5, as for each picture smaller than its file.
      await colours(page, await part(), none, tint ?? "#ffffff", 5);
    }
  });

  // Before that, CSS would paint nothing: a video of a page held at that moment shows it, a screenshot comes too late.
  test("a picture that becomes smaller than its file waits for each of its files to be decoded", async ({ page }) => {
    await spawn(page, { ...BIG, tint: ORANGE });
    await settle(page);
    const decoding = await page.evaluateHandle(() => {
      const { decode } = HTMLImageElement.prototype;
      const waiting: (() => void)[] = [];
      HTMLImageElement.prototype.decode = async function () {
        await new Promise<void>((go) => waiting.push(go));
        return decode.call(this);
      };
      return waiting;
    });
    /** Lets the last one that waits go on, once `count` of them wait. */
    const end = (count: number) => decoding.evaluate(async (waiting, much) => {
      while (waiting.length < much) await new Promise(requestAnimationFrame);
      waiting.pop()?.();
    }, count);
    const canvases = page.locator("[data-gwen-slot] canvas");
    // 14 frames: a colour that stays 10 of them is an old one.
    const seen = async (frames = 5) => {
      await settle(page, frames);
      return { canvases: await canvases.count(), filters: await filtered(page) };
    };
    const [canvas, filter, file] = [{ canvases: 1, filters: 0 }, { canvases: 0, filters: 1 }, { canvases: 0, filters: 0 }];
    await seen(14);
    // Its colour is an old one: the part in this colour is asked first, then the part as it is, which is no use alone.
    await page.evaluate(() => globalThis.__images?.camera(0.1));
    expect(await seen()).toEqual(canvas);
    await end(2);
    expect(await seen()).toEqual(canvas);
    await end(1);
    expect(await seen(30)).toEqual(file);
    // A new colour: a filter on the part, until the part has a file in this colour.
    await change(page, { tint: "#00ff00" });
    expect(await seen(14)).toEqual(filter);
    await end(1);
    expect(await seen(30)).toEqual(file);
  });

  test("a zoom that trembles about the size of the file does not change the way at each frame", async ({ page }) => {
    await spawn(page, { ...BIG, tint: ORANGE });
    const changes = await page.evaluate(async () => {
      const el = document.querySelector("[data-gwen-slot] > div");
      const frames = async (list: readonly number[]) => {
        for (const zoom of list) {
          globalThis.__images?.camera(zoom);
          await new Promise(requestAnimationFrame);
        }
      };
      let seen = 0;
      const watch = new MutationObserver((all) => void (seen += all.filter(({ addedNodes }) => addedNodes.length > 0).length));
      if (el) watch.observe(el, { childList: true });
      // One pixel of the file is one pixel of the screen at a zoom of 1/6.
      do await frames(Array.from({ length: 30 }, () => 0.12));
      while (document.querySelector("[data-gwen-slot] canvas")); // its part is not decoded yet
      const small = seen;
      await frames(Array.from({ length: 60 }, (_, at) => (at % 2 ? 0.98 : 1.04) / 6));
      const trembled = seen - small;
      await frames(Array.from({ length: 10 }, () => 0.25));
      return { small, trembled, large: seen - small - trembled };
    });
    expect(changes).toEqual({ small: 1, trembled: 0, large: 1 });
  });

  for (const [name, look, files] of [["", SOLID, 0], [", smaller than its file", { ...SOLID, w: 9 }, 1], [", with repeat", { ...SOLID, repeat: [8, 8], w: 30, h: 30 }, 1]] as const)
    test(`100 actors with one colour that stays: one file at most, and nothing to filter when they move${name}`, async ({ page }) => {
      await known(page, look, ORANGE, files > 0);
      const count = await counted(page);
      const made = await filesOf(page);
      const first = await page.evaluate(async (one) => {
        for (let i = 0; i < 100; i += 1)
          globalThis.__images?.spawn(`a${i}`, { ...one, tint: (["#fa0", "#ffaa00", "#FFAA00"] as const)[i % 3] }, [(i % 12) * 40 - 220, Math.floor(i / 12) * 40 - 160], 1, i);
        await new Promise(requestAnimationFrame);
        return document.querySelectorAll('[data-gwen-slot] > div[style*="filter("]').length;
      }, look);
      expect(first).toBe(files * 100);
      await made.evaluate(({ ready }) => ready());
      expect(await filtered(page)).toBe(0);
      // A size, a side or a pose leaves the colour, and its file.
      await page.evaluate((w) => globalThis.__images?.set("a1", { w, flipX: true }), (look.w ?? 30) - 1);
      await settle(page);
      expect(await filtered(page)).toBe(0);
      // One more actor has the file at once.
      await spawn(page, { ...look, tint: "#ffaa00" });
      expect(await filtered(page)).toBe(0);
      expect(await count.evaluate(({ made }) => made)).toBe(files);
    });

  for (const [name, every, files] of [["that comes back every 20 frames", 5, 8], ["that is new at each frame", 1, 0]] as const)
    test(`a crowd smaller than its file, with a part ${name}: ${files} files made`, async ({ page }) => {
      const count = await counted(page);
      const filters = await page.evaluate(async ([look, frames, parts]) => {
        let seen = 0;
        const partAt = (at: number) => [at % parts, 8, 32, 32] as const;
        for (let i = 0; i < 12; i += 1) globalThis.__images?.spawn(`a${i}`, { ...look, frame: partAt(0), tint: "#ffaa00" }, [i * 40 - 220, 0]);
        // The parts have their files after some turns of the animation.
        for (let frame = 0; frame < 80; frame += 1) {
          if (frame % frames === 0) for (let i = 0; i < 12; i += 1) globalThis.__images?.set(`a${i}`, { frame: partAt(frame / frames) });
          await new Promise(requestAnimationFrame);
          if (frame >= 60) seen += document.querySelectorAll('[data-gwen-slot] > div[style*="filter("]').length;
        }
        return seen;
      }, [{ ...SOLID, w: 9 }, every, every === 5 ? 4 : 32] as const);
      expect({ files: await count.evaluate(({ made }) => made), filters }).toEqual({ files, filters: 0 });
    });

  test("a part that moves every 3 frames keeps its way, and is sharp once it comes back", async ({ page }) => {
    const look = { ...SOLID, frame: [0, 0, 32, 32], w: 9, tint: ORANGE } as const;
    const changes = (parts: number, first: number) =>
      page.evaluate(async ([many, from, one]) => {
        // In the same frame: a slow page would else show it long enough to get a file.
        if (many === 16) globalThis.__images?.spawn("hero", one, [0, 0]);
        const el = document.querySelector("[data-gwen-slot] > div");
        let seen = 0;
        const watch = new MutationObserver((all) => void (seen += all.filter(({ addedNodes }) => addedNodes.length > 0).length));
        if (el) watch.observe(el, { childList: true });
        for (let frame = 0; frame < 48; frame += 1) {
          // Not the first turn: its parts get their files.
          if (frame < 3 * many && many < 16) seen = 0;
          if (frame % 3 === 0) globalThis.__images?.set("hero", { frame: [from + ((frame / 3) % many), 8, 32, 32] });
          await new Promise(requestAnimationFrame);
        }
        return seen;
      }, [parts, first, look] as const);
    const count = await counted(page);
    // Each part is new: it stays as it came, and makes no file.
    expect({ changes: await changes(16, 0), files: await count.evaluate(({ made }) => made) }).toEqual({ changes: 0, files: 0 });
    // At most one: from the canvas to the files.
    expect(await changes(4, 20)).toBeLessThanOrEqual(1);
    await expect(page.locator("[data-gwen-slot] canvas")).toHaveCount(0);
  });

  test("a part that moves every 12 to 15 frames does not go from soft to sharp each time", async ({ page }) => {
    const changes = await page.evaluate(async (look) => {
      globalThis.__images?.spawn("hero", look, [0, 0]);
      const el = document.querySelector("[data-gwen-slot] > div");
      let seen = 0;
      const watch = new MutationObserver((all) => void (seen += all.filter(({ addedNodes }) => addedNodes.length > 0).length));
      if (el) watch.observe(el, { childList: true });
      for (let part = 0; part < 12; part += 1) {
        globalThis.__images?.set("hero", { frame: [part, 8, 32, 32] });
        for (let left = [12, 14, 13, 15][part % 4] ?? 0; left > 0; left -= 1) await new Promise(requestAnimationFrame);
      }
      return seen;
    }, { ...SOLID, frame: [0, 0, 32, 32], w: 9, tint: ORANGE } as const);
    // The first part gets its file, the second one goes back to a canvas.
    expect(changes).toBeLessThanOrEqual(2);
    // The last one stays: it is sharp.
    await settle(page, 30);
    await expect(page.locator("[data-gwen-slot] canvas")).toHaveCount(0);
  });

  // 16 parts of 256 by 256 in each colour: 13 MB for three of them, 21 MB for five. And 4 MB with no colour, for a time.
  for (const [colors, how, canvases] of [[2, "are all files", 0], [3, "are all files", 0], [5, "stay in their canvas", 10]] as const)
    test(`an animated crowd of ${colors} colours: its parts ${how}, and no turn makes a file or changes one`, async ({ page }) => {
      const image = await white(page);
      const count = await counted(page);
      const time = await clock(page);
      /** `sharp`: 600 frames at most, until no canvas shows for a whole turn. */
      const turn = (first: number, frames: number, used: number = colors, sharp = false) =>
        page.evaluate(async ([file, many, from, length, files]) => {
          const partAt = (frame: number, i: number) => [((Math.floor(frame / 2) + i * 3) % 16) * 50, 0, 256, 256] as const;
          const tints = ["#ff8800", "#00ff88", "#8800ff", "#88ff00", "#0088ff"] as const;
          const all = Array.from({ length: 10 }, (_, i) => `a${i}`);
          if (from === 0)
            for (const [i, name] of all.entries())
              globalThis.__images?.spawn(name, { image: file, frame: partAt(0, i), w: 40, tint: tints[i % many] }, [i * 44 - 200, 0]);
          // This one stays still: it has its file in a crowd too.
          if (from === 0) globalThis.__images?.spawn("still", { image: file, frame: partAt(0, 0), w: 40, tint: tints[0] }, [0, 90]);
          let changes = 0;
          const watch = new MutationObserver((seen) => void (changes += seen.filter(({ addedNodes }) => addedNodes.length > 0).length));
          for (const el of document.querySelectorAll("[data-gwen-slot] > div")) watch.observe(el, { childList: true });
          const canvases = () => document.querySelectorAll("[data-gwen-slot] canvas").length;
          for (let [frame, none] = [from, 0]; frame < from + length && !(files && none >= 32); frame += 1) {
            if (frame % 2 === 0) for (const [i, name] of all.entries()) globalThis.__images?.set(name, { frame: partAt(frame, i), tint: tints[i % many] });
            await new Promise(requestAnimationFrame);
            none = canvases() > 0 ? 0 : none + 1;
          }
          watch.disconnect();
          return { changes, canvases: canvases() };
        }, [image, used, first, frames, sharp] as const);
      // The first turn has new parts, and the second one makes the files. With the ones of no colour, that can be over
      // 16 MB for a moment: the third one makes again what was lost.
      const marks: string[] = [];
      let at = Date.now();
      const slow = await page.evaluateHandle(() => {
        const seen = { frames: 0, long: [] as number[] };
        const { requestAnimationFrame: next } = window;
        let last = Date.now();
        const loop = () => {
          const now = Date.now();
          seen.frames += 1;
          if (now - last > 100) seen.long.push(now - last);
          last = now;
          next(loop);
        };
        next(loop);
        return seen;
      });
      const l0 = () => { const d = Date.now() - at; at = Date.now(); return d; };
      await turn(0, canvases > 0 ? 128 : 600, colors, canvases === 0);
      marks.push(`1 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      const before = await count.evaluate(({ made }) => made);
      // A file that is not held any more is lost now, not when the browser likes.
      await page.requestGC();
      marks.push(`2 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      const seen = await turn(128, 64);
      marks.push(`3 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      const made = await count.evaluate((now) => now.made);
      expect({ made: made - before, ...seen }).toEqual({ made: 0, changes: 0, canvases });
      expect(await filtered(page)).toBe(0);
      marks.push(`4 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      // 61 files are 16 MB.
      if (canvases > 0) expect(before).toBeLessThanOrEqual(61);
      // With one colour, all the parts are files again, 4 seconds later.
      await turn(192, 32, 1);
      marks.push(`5 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      await time.evaluate(({ pass }, ms) => pass(ms), OVER);
      marks.push(`6 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      expect((await turn(224, 600, 1, true)).canvases).toBe(0);
      marks.push(`7 ${l0()} ms ${JSON.stringify(await slow.jsonValue())} made ${await count.evaluate((now) => now.made)}`);
      console.log(`MARKS ${colors} ${marks.join(' | ')}`);
    });

  test("the files of the parts that are shown no more are freed, but the last 16 MB", async ({ page }) => {
    const image = await white(page);
    await page.evaluate((file) => globalThis.__images?.preload(file), image);
    const count = await counted(page);
    const files = await filesOf(page);
    // 24 parts of 1 MB each.
    await page.evaluate(([file, tint]) => {
      for (let at = 0; at < 24; at += 1)
        globalThis.__images?.spawn(`a${at}`, { image: file, frame: [at, 0, 512, 512], w: 40, tint }, [(at % 8) * 60 - 210, 0]);
    }, [image, ORANGE] as const);
    // Less the ones that are freed: 24 are left, whatever the browser has collected.
    const kept = async () => {
      await files.evaluate(({ ready }) => ready());
      return count.evaluate(({ made, freed }) => made - freed);
    };
    expect(await kept()).toBe(24);
    expect(await page.locator("[data-gwen-slot] canvas").count()).toBe(0);
    await page.evaluate(() => {
      for (let at = 0; at < 24; at += 1) globalThis.__images?.set(`a${at}`, { frame: [0, 0, 512, 512] });
    });
    // The browser frees them when it collects its garbage: asked here, or it does so when it likes.
    for (let time = 0; time < 2; time += 1) {
      await settle(page, 3);
      await page.requestGC();
    }
    const left = await kept();
    expect(left).toBeLessThanOrEqual(19);
    expect(left).toBeGreaterThanOrEqual(15);
  });

  // On a slow machine, the browser collects its garbage in the one long frame that makes the files.
  test("a file is not made again when the garbage is collected before its picture shows it", async ({ page }) => {
    const image = await white(page);
    const count = await counted(page);
    // The page draws no frame from the moment where the 24 files are asked, until `go`.
    const held = await page.evaluateHandle(async ([file, tint]) => {
      const { requestAnimationFrame: next } = window;
      const { decode } = HTMLImageElement.prototype;
      const waiting: FrameRequestCallback[] = [];
      let [asked, ready] = [0, 0];
      HTMLImageElement.prototype.decode = async function () {
        await decode.call(this);
        ready += 1;
      };
      const { toBlob } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.toBlob = function (...given) {
        asked += 1;
        return toBlob.apply(this, given);
      };
      window.requestAnimationFrame = (call) => (asked < 24 ? next(call) : waiting.push(call));
      for (let at = 0; at < 24; at += 1)
        globalThis.__images?.spawn(`a${at}`, { image: file, frame: [at, 0, 512, 512], w: 40, tint }, [(at % 8) * 60 - 210, 0]);
      while (ready < 24) await new Promise((go) => setTimeout(go, 10));
      return () => {
        window.requestAnimationFrame = next;
        for (const call of waiting) next(call);
      };
    }, [image, ORANGE] as const);
    for (let time = 0; time < 3; time += 1) await page.requestGC();
    await held.evaluate((go) => go());
    await settle(page, 30);
    expect(await count.evaluate(({ made, freed }) => ({ made, freed }))).toEqual({ made: 24, freed: 0 });
    expect(await page.locator("[data-gwen-slot] canvas").count()).toBe(0);
  });

  for (const [wide, left] of [[256, 0], [257, 1]] as const)
    test(`a colour that stays ${left ? "makes no" : "makes a"} file of a part of ${wide} by 256`, async ({ page }) => {
      // Its colour is an old one when it gets smaller than its file.
      await page.evaluate(() => globalThis.__images?.camera(8));
      await spawn(page, { image: await white(page), frame: [0, 0, wide, 256], w: 40, tint: ORANGE });
      await settle(page, 14);
      await expect(page.locator("[data-gwen-slot] canvas")).toHaveCount(1);
      await page.evaluate(() => globalThis.__images?.camera(1));
      await expect(page.locator("[data-gwen-slot] canvas")).toHaveCount(0);
      await settle(page, 6);
      expect(await filtered(page)).toBe(left);
    });
});
