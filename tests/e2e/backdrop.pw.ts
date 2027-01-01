/** The maps of `useTiles` and the pictures of `useScenery`, in a built game (#149): what Chromium paints. */
import { expect, test } from "@playwright/test";
import { BLOCK, BLUE, CLEAR, COLOURS, DATA, GAME, GREEN, HALVES, RED, SIDE, WORLD } from "./support/backdrop.js";
import { add, block, call, pixelsAt, seamTests, start, viewportTests } from "./support/backdrop.js";

test.use(GAME);
seamTests();
viewportTests();

for (const [zoom, x, y, turn] of [[0.75, 0, 0, 0], [1, 16, -8, 0], [1.5, -35, 27, 0], [2, 101, -53, 0], [1.5, 30, -20, 0.4]] as const)
  test(`at zoom ${zoom}, turned by ${turn}, each tile is the one of the data, and 0 is a hole`, async ({ page }) => {
    await start(page);
    await add(page, WORLD);
    await call(page, "look", [x, y, zoom, turn]);
    const [cos, sin] = [Math.cos(-turn) * zoom, Math.sin(-turn) * zoom];
    const cells = Array.from(DATA.tiles, (tile, at) => {
      const [across, down] = [(at % 40) * SIDE + SIDE / 2 - 320 - x, Math.floor(at / 40) * SIDE + SIDE / 2 - 240 - y];
      const place = [200 + across * cos - down * sin, 150 + across * sin + down * cos] as const;
      return { place, colour: (COLOURS[tile - 1] ?? [0, 0, 0, 0]).join() };
    }).filter(({ place: [left, top] }) => left > 41 && left < 400 && top > 0 && top < 300);
    expect(cells.length).toBeGreaterThan(100);
    expect(await pixelsAt(page, cells.map(({ place }) => place))).toEqual(cells.map(({ colour }) => colour));
  });

test("only the chunks that touch the view are drawn, and nothing when nothing moves", async ({ page }) => {
  await page.addInitScript(() => {
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = new Proxy(drawImage, {
      apply(own, context: CanvasRenderingContext2D, given) {
        // A chunk is not in the page.
        if (context.canvas.isConnected) Reflect.set(globalThis, "__draws", Number(Reflect.get(globalThis, "__draws") ?? 0) + 1);
        Reflect.apply(own, context, given);
      },
    });
  });
  const draws = (): Promise<number> =>
    page.evaluate(async () => {
      Reflect.set(globalThis, "__draws", 0);
      await globalThis.__backdrops.drawn?.();
      return Number(Reflect.get(globalThis, "__draws"));
    });
  await start(page);
  const id = await add(page, { maps: [{ ...BLOCK, grid: block(200, 50) }] });
  // A chunk has 256 units on each side, and the view has 400 by 300. The same camera, then a change that shows nothing.
  for (const [name, x, y, count] of [["in the middle", 1600, 400, 9], ["at the corner", 0, 0, 1], ["outside", -300, 0, 0]] as const) {
    await call(page, "look", [x, y, 1]);
    await call(page, "drawn");
    expect(await draws(), `${name}, still`).toBe(0);
    await page.evaluate((at) => globalThis.__backdrops.set?.(at, 0, {}), id);
    expect(await draws(), name).toBe(count);
  }
});

for (const [zoom, half] of [[1, 50], [2, 100]] as const)
  test(`at zoom ${zoom}, a camera that moves by 100 moves a layer at 0.5 by ${half} pixels, and one at 0 by none`, async ({ page }) => {
    await start(page);
    await add(page, { maps: [{ ...BLOCK, parallax: [0.5, 0] }] });
    const edges = [[199, 151], [200, 151], [199 - half, 151], [200 - half, 151], [200 - half, 149], [200 - half, 150]] as const;
    await call(page, "look", [0, 0, zoom]);
    expect((await pixelsAt(page, edges)).slice(0, 2)).toEqual([CLEAR, RED]);
    await call(page, "look", [100, 100, zoom]);
    expect((await pixelsAt(page, edges)).slice(2)).toEqual([CLEAR, RED, CLEAR, RED]);
  });

test("from the back: a layer of order 0, the map behind, the looks, the map in front, a layer of order 1. A map does not follow its actor", async ({ page }) => {
  await start(page);
  const at = [-200, -20] as const; // over the marks of the two layers
  const long = (n: number) => ({ ...BLOCK, grid: block(20, 3, n), at });
  // The box of the actor at (30, 20) goes from 220 to 240. Its mark has the order of a look, not the one of a map.
  const points = [[10, 150], [30, 150], [230, 165], [210, 165]] as const;
  const box = { w: 20, h: 20, color: "#0000ff", order: -5 } as const;
  const id = await add(page, { maps: [long(1), long(2)], box });
  const HUD = "238,238,238,255";
  expect(await pixelsAt(page, points)).toEqual([GREEN, HUD, BLUE, GREEN]);
  await call(page, "set", id, 0, { order: 1 });
  expect(await pixelsAt(page, points)).toEqual([RED, HUD, BLUE, RED]);
  await call(page, "set", id, 1, { order: 1 });
  expect(await pixelsAt(page, points), "equal orders").toEqual([GREEN, HUD, BLUE, GREEN]);
  const front = await add(page, { maps: [{ ...long(1), front: true }] });
  expect(await pixelsAt(page, points), "in front").toEqual([RED, HUD, RED, RED]);
  expect(await page.evaluate(() => document.elementFromPoint(210, 165)?.tagName), "a click goes through").toBe("HTML");
  await call(page, "set", front, 0, { visible: false });
  expect(await pixelsAt(page, points)).toEqual([GREEN, HUD, BLUE, GREEN]);
  await call(page, "remove", front);
  await call(page, "remove", id);
  expect(await pixelsAt(page, points), "after the actors").toEqual(["17,17,17,255", HUD, CLEAR, CLEAR]);
  expect(await page.locator("canvas").count()).toBe(0);
});

test("scenery repeats on its axis alone, on both sides, and with no `repeat` it is one picture", async ({ page }) => {
  await start(page);
  // The picture goes from 190 to 290.
  const look = { image: HALVES, pixelated: true, at: [-10, -20] } as const;
  const row = [80, 130, 180, 200, 250, 300, 350].map((x) => [x, 150] as const);
  const column = [5, 110, 145, 295].map((y) => [200, y] as const);
  const seen: string[][] = [];
  for (const repeat of [undefined, "x", "y"] as const) {
    const id = await add(page, { scenery: [{ ...look, ...(repeat && { repeat }) }] });
    seen.push(await pixelsAt(page, [...row, ...column]));
    await call(page, "remove", id);
  }
  const one = [CLEAR, CLEAR, CLEAR, GREEN, BLUE, CLEAR, CLEAR];
  const copies = [BLUE, GREEN, BLUE, GREEN, BLUE, GREEN, BLUE];
  const middle = [CLEAR, CLEAR, GREEN, CLEAR];
  expect(seen).toEqual([[...one, ...middle], [...copies, ...middle], [...one, GREEN, GREEN, GREEN, GREEN]]);
});

test("in production, a wrong map draws its good tiles with no error, and a map with a wrong side draws nothing", async ({ page }) => {
  await start(page);
  const grid = { tiles: [1, -2, 1.5, 9, 3], mapWidthTiles: 3, mapHeightTiles: 2 };
  await add(page, { maps: [{ ...BLOCK, grid }, { ...BLOCK, grid: { ...grid, mapWidthTiles: 2.5 }, at: [0, 48] }] });
  const points = Array.from({ length: 12 }, (_, at) => [208 + (at % 3) * 16, 158 + Math.floor(at / 3) * 16] as const);
  const empty = Array.from({ length: 7 }, () => CLEAR);
  expect(await pixelsAt(page, points)).toEqual([RED, CLEAR, CLEAR, CLEAR, BLUE, ...empty]);
  expect(await call(page, "errors")).toEqual([]);
});
