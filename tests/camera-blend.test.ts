import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { RenderHostPlugin } from "@gwenjs/renderer-core";
import type { CameraState } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import type { HTMLRendererPluginOptions } from "../src/html-plugin.js";
import {
  camera,
  closeSessions,
  inner,
  LAYERS,
  moveEachUpdate,
  openSession,
  slotTransform,
  spawnAt,
  turned,
} from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

/** 300 px/s at 60 steps per second. */
const SPEED = 5;
const FULL = { x: 0, y: 0, width: 1, height: 1 };

interface Point {
  readonly x: number;
  readonly y: number;
}

function htmlOn(session: Session, layer: string, key: string): HTMLRendererHandle {
  const [html] = session.handle.engine.run(() => withCleanup(() => useHTML(layer, key)));
  return html;
}

/** A mark that never moves in the world. */
function stillMark(session: Session, x = 0, y = 0, layer = "world"): void {
  htmlOn(session, layer, "mark").syncWorldPosition(x, y);
}

/** Writes the cameras of step 1, 2, 3... once per step, as `CameraSystem` does. */
function driveCameras(session: Session, at: (step: number) => readonly CameraState[]): void {
  const cameras = session.handle.engine.inject("cameraManager");
  let step = 0;
  session.handle.engine.hooks.hook("engine:update", () => {
    step += 1;
    cameras.clearFrame();
    for (const state of at(step)) cameras.set(state.viewportId, state);
  });
}

/** Place on the screen of a slot of a world layer: the transform of the layer, then the one of the slot. */
function onScreen(session: Session, key = "mark", layer = "world"): Point {
  const number = "(-?[0-9.e-]+)";
  const outer = new RegExp(`^translate\\(${number}px, ${number}px\\) scale\\(${number}\\)$`).exec(
    inner(session.container, layer).style.transform,
  );
  const slot = new RegExp(`^translate\\(${number}px, ${number}px\\)$`).exec(
    slotTransform(session.container, layer, key) ?? "",
  );
  if (outer === null || slot === null) throw new Error(`no transform for ${layer}/${key}`);
  const zoom = Number(outer[3]);
  return {
    x: Number(outer[1]) + Number(slot[1]) * zoom,
    y: Number(outer[2]) + Number(slot[2]) * zoom,
  };
}

/** What `read` gives after each of `frames` frames of a display at `hz`. */
async function eachFrame<T>(
  session: Session,
  hz: number,
  frames: number,
  read: () => T,
): Promise<T[]> {
  const seen: T[] = [];
  for (let frame = 0; frame < frames; frame += 1) {
    await session.handle.advance(1, 1 / hz);
    seen.push(read());
  }
  return seen;
}

/** The moves from one frame to the next, to 1/1000 px. */
function moves(places: readonly number[]): number[] {
  return places.slice(1).map((place, i) => Math.round((place - places[i]) * 1000) / 1000 + 0);
}

const repeat = (value: number, times: number): number[] =>
  Array.from({ length: times }, () => value);

describe("world layers are drawn at the blended camera pose (real engine)", () => {
  it("a still mark moves 2.5 px at each frame at 120 Hz", async () => {
    const session = await openSession({}, true, 60);
    stillMark(session);
    driveCameras(session, (step) => [camera(step * SPEED, step * 2)]);
    await session.handle.advance(12, 1 / 120);
    const seen = await eachFrame(session, 120, 13, () => onScreen(session));
    expect(moves(seen.map(({ x }) => x))).toEqual(repeat(-2.5, 12));
    expect(moves(seen.map(({ y }) => y))).toEqual(repeat(-1, 12));
  });

  it("a still mark moves evenly at 144 Hz", async () => {
    const session = await openSession({}, true, 60);
    stillMark(session);
    driveCameras(session, (step) => [camera(step * SPEED, 0)]);
    await session.handle.advance(12, 1 / 144);
    const seen = await eachFrame(session, 144, 25, () => onScreen(session).x);
    expect(moves(seen)).toEqual(repeat(-2.083, 24));
  });

  it.each([120, 144])(
    "html.follow on the entity the camera follows stays in place at %i Hz while the scenery moves",
    async (hz) => {
      const session = await openSession({}, true, 60);
      const hero = spawnAt(session, 0);
      moveEachUpdate(session, hero, SPEED);
      htmlOn(session, "world", "hero").follow(hero);
      stillMark(session);
      driveCameras(session, (step) => [camera(step * SPEED, 0)]);
      await session.handle.advance(24, 1 / hz);
      const seen = await eachFrame(session, hz, 25, () => ({
        hero: onScreen(session, "hero").x,
        mark: onScreen(session).x,
      }));
      expect(moves(seen.map((frame) => frame.hero))).toEqual(repeat(0, 24));
      expect(moves([seen[0].mark, seen[24].mark])).toEqual([
        Math.round((-24 * 300 * 1000) / hz) / 1000,
      ]);
    },
  );

  it("at 60 Hz a still mark moves 5 px per frame, at most one step late", async () => {
    const session = await openSession({}, true, 60);
    stillMark(session);
    driveCameras(session, (step) => [camera(step * SPEED, 0)]);
    await session.handle.advance(12, 1 / 60);
    const cameras = session.handle.engine.inject("cameraManager");
    const seen = await eachFrame(session, 60, 13, () => ({
      mark: onScreen(session).x,
      late: onScreen(session).x - (400 - (cameras.get("main")?.worldTransform.position.x ?? NaN)),
    }));
    expect(moves(seen.map(({ mark }) => mark))).toEqual(repeat(-SPEED, 12));
    for (const { late } of seen) {
      expect(late).toBeGreaterThanOrEqual(0);
      expect(late).toBeLessThanOrEqual(SPEED);
    }
  });

  it("zoom 2 doubles the even move and scales the layer", async () => {
    const session = await openSession({}, true, 60);
    stillMark(session, 10);
    driveCameras(session, (step) => [camera(step * SPEED, 0, 2)]);
    await session.handle.advance(12, 1 / 120);
    const seen = await eachFrame(session, 120, 13, () => onScreen(session).x);
    expect(moves(seen)).toEqual(repeat(-5, 12));
    expect(inner(session.container, "world").style.transform).toMatch(/ scale\(2\)$/);
  });

  /** The scale of the world layer: pixels per world unit. */
  const scaleOf = (session: Session): number =>
    Number(/ scale\(([0-9.e-]+)\)$/.exec(inner(session.container, "world").style.transform)?.[1]);

  it.each([60, 120, 144])(
    "a camera held on the left edge of the world keeps the edge at 0 through a zoom-out at %i Hz",
    async (hz) => {
      const session = await openSession({}, true, 60);
      stillMark(session);
      driveCameras(session, (step) => {
        const zoom = step < 12 ? 1 : 1 / 1.15;
        return [camera(400 / zoom, 0, zoom)];
      });
      await session.handle.advance(6, 1 / hz);
      const seen = await eachFrame(session, hz, 36, () => ({
        edge: onScreen(session).x,
        zoom: scaleOf(session),
      }));
      expect(seen[0].zoom).toBe(1);
      expect(seen[35].zoom).toBeCloseTo(1 / 1.15, 6);
      for (const { edge } of seen) expect(edge).toBeCloseTo(0, 6);
    },
  );

  it.each([60, 120, 144])(
    "a zoom-out at a constant ratio per step resizes the layer evenly at %i Hz",
    async (hz) => {
      const session = await openSession({}, true, 60);
      driveCameras(session, (step) => [camera(0, 0, 1.02 ** -step)]);
      await session.handle.advance(12, 1 / hz);
      const seen = await eachFrame(session, hz, 25, () => scaleOf(session));
      for (const [i, scale] of seen.slice(1).entries()) {
        expect(seen[i] / scale).toBeCloseTo(1.02 ** (60 / hz), 3);
      }
    },
  );

  it("parallax 0.5 halves the even move", async () => {
    const session = await openSession(
      {
        layers: {
          world: {
            order: 10,
            coordinate: "world",
            viewportId: "main",
            parallax: { x: 0.5, y: 0.5 },
          },
        },
      },
      true,
      60,
    );
    stillMark(session);
    driveCameras(session, (step) => [camera(step * SPEED, 0)]);
    await session.handle.advance(12, 1 / 120);
    const seen = await eachFrame(session, 120, 13, () => onScreen(session).x);
    expect(moves(seen)).toEqual(repeat(-1.25, 12));
  });

  it("each viewport is drawn at its own camera, next to one without a camera and one whose camera is not active", async () => {
    const layers: HTMLRendererPluginOptions["layers"] = {
      world: { order: 1, coordinate: "world", viewportId: "main" },
      off: { order: 2, coordinate: "world", viewportId: "off" },
      p1: { order: 3, coordinate: "world", viewportId: "p1" },
      p2: { order: 4, coordinate: "world", viewportId: "p2" },
    };
    const names = ["world", "off", "p1", "p2"];
    const session = await openSession({ layers }, true, 60);
    const viewports = session.handle.engine.inject("viewportManager");
    driveCameras(session, (step) => [
      camera(step * 40, 0, 1, false, "off"),
      camera(step * SPEED, 0, 1, true, "p1"),
      camera(1000 - step * 2, 0, 1, true, "p2"),
    ]);
    await session.handle.advance(6, 1 / 120);
    // Added after the first frames: the engine draws more cameras than it had viewports.
    viewports.set("off", FULL);
    viewports.set("p1", { x: 0, y: 0, width: 0.5, height: 1 });
    viewports.set("p2", { x: 0.5, y: 0, width: 0.5, height: 1 });
    for (const name of names) stillMark(session, 0, 0, name);
    await session.handle.advance(6, 1 / 120);
    const seen = await eachFrame(session, 120, 13, () =>
      names.map((name) => onScreen(session, "mark", name).x),
    );
    expect(seen.map((frame) => frame[0])).toEqual(repeat(400, 13));
    expect(seen.map((frame) => frame[1])).toEqual(repeat(400, 13));
    expect(moves(seen.map((frame) => frame[2]))).toEqual(repeat(-2.5, 12));
    expect(moves(seen.map((frame) => frame[3]))).toEqual(repeat(1, 12));
    // 25 frames are 13 steps at most: p2 is still near x = 1000, centred on 200.
    expect(seen[12][3]).toBeGreaterThan(-800);
    expect(seen[12][3]).toBeLessThan(-770);
  });

  it("a camera that turns is drawn between two steps: its turn and its place", async () => {
    const session = await openSession({}, true, 60);
    driveCameras(session, (step) => [turned(camera(step * SPEED, 40), step * 0.1)]);
    await session.handle.advance(12, 1 / 120);
    const layer = /^translate\(400px, 300px\) rotate\((.+)rad\) scale\(1\) translate\((.+)px, -40px\)$/;
    const seen = await eachFrame(session, 120, 13, () => {
      const [, turn, x] = layer.exec(inner(session.container, "world").style.transform) ?? [];
      return { turn: Number(turn), x: Number(x) };
    });
    expect(moves(seen.map(({ turn }) => turn))).toEqual(repeat(-0.05, 12));
    expect(moves(seen.map(({ x }) => x))).toEqual(repeat(-2.5, 12));
  });

  it("at physicsHz 0 the layer is drawn at the camera state of the frame", async () => {
    const session = await openSession({}, true, 0);
    stillMark(session);
    driveCameras(session, (step) => [camera(step * SPEED, 0)]);
    const cameras = session.handle.engine.inject("cameraManager");
    await session.handle.advance(2, 1 / 120);
    const seen = await eachFrame(session, 120, 6, () => ({
      mark: onScreen(session).x,
      state: 400 - (cameras.get("main")?.worldTransform.position.x ?? NaN),
    }));
    expect(seen.map(({ mark }) => mark)).toEqual(seen.map(({ state }) => state));
    expect(moves(seen.map(({ mark }) => mark))).toEqual(repeat(-SPEED, 5));
  });

  it("without a screen service a still mark moves evenly too", async () => {
    const session = await openSession({}, false, 60);
    const { handle, container } = session;
    await handle.engine.use(RenderHostPlugin({ container }));
    await handle.engine.use(HTMLRendererPlugin({ layers: LAYERS }));
    expect(handle.engine.tryInject("screenService")).toBeUndefined();
    stillMark(session);
    driveCameras(session, (step) => [camera(step * SPEED, 0)]);
    await handle.advance(12, 1 / 120);
    const seen = await eachFrame(session, 120, 13, () => onScreen(session).x);
    expect(moves(seen)).toEqual(repeat(-2.5, 12));
  });

  it("pixelPerfect puts the layer on whole pixels between two steps", async () => {
    const session = await openSession({}, true, 60);
    stillMark(session);
    driveCameras(session, (step) => [{ ...camera(step * SPEED, 0), pixelPerfect: true }]);
    await session.handle.advance(12, 1 / 120);
    const seen = await eachFrame(session, 120, 13, () => onScreen(session).x);
    // 2.5 px per frame, each place rounded.
    expect(new Set(moves(seen))).toEqual(new Set([-2, -3]));
  });

  /** The place of the mark and the one the camera state asks for, over a jump at step 12. */
  async function acrossJump(session: Session, hz: number, zoom: number) {
    const cameras = session.handle.engine.inject("cameraManager");
    stillMark(session);
    await session.handle.advance(6, 1 / hz);
    return eachFrame(session, hz, 36, () => ({
      drawn: onScreen(session).x,
      state: 400 - (cameras.get("main")?.worldTransform.position.x ?? NaN) * zoom,
    }));
  }

  /** Nothing is drawn between `before` and `after`, and the jump shows in the frame of its step. */
  function expectCut(
    seen: ReadonlyArray<{ drawn: number; state: number }>,
    before: number,
    after: number,
  ): void {
    const jump = seen.findIndex(({ state }) => state <= after);
    expect(jump).toBeGreaterThan(0);
    for (const { drawn } of seen.slice(0, jump)) expect(drawn).toBeGreaterThanOrEqual(before);
    for (const { drawn } of seen.slice(jump)) expect(drawn).toBeLessThanOrEqual(after);
    expect(seen[jump].drawn).toBe(seen[jump].state);
  }

  it.each([60, 120, 144])(
    "a camera moved 1,000 px at once is drawn at the new place at the next frame at %i Hz",
    async (hz) => {
      const session = await openSession({}, true, 60);
      driveCameras(session, (step) => [camera(step + (step < 12 ? 0 : 1000), 0)]);
      expectCut(await acrossJump(session, hz, 1), 400 - 11, 400 - 1012);
    },
  );

  it.each([60, 120, 144])(
    "camera:switch to a camera 300 px away is drawn at the new place at the next frame at %i Hz",
    async (hz) => {
      const session = await openSession({}, true, 60);
      const { engine } = session.handle;
      const from = engine.createEntity();
      const to = engine.createEntity();
      // At zoom 0.5 a quarter of the view is 400 px: the distance alone is not a cut.
      driveCameras(session, (step) => {
        if (step === 12)
          void engine.hooks.callHook("camera:switch", { viewportId: "main", from, to });
        return [camera(step + (step < 12 ? 0 : 300), 0, 0.5)];
      });
      expectCut(await acrossJump(session, hz, 0.5), 400 - 11 / 2, 400 - 312 / 2);
    },
  );
});
