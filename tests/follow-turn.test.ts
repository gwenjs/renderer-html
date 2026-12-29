// A followed element turns and scales with its actor, at the drawn pose of its place (#62).
// Real engine and real WASM, real render host, real plugin (happy-dom).
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { defineActor, onStart, useActor, useEntityId, useTransform } from "#gwen/actor";
import { onRender } from "#gwen/system";
import type { EntityId, SpawnPlace } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { closeSessions, openSession } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const STEP = 1 / 60;
const HALF_STEP = 1 / 120;
const QUARTER = Math.PI / 2;

interface Part {
  readonly id: EntityId;
  readonly transform: ReturnType<typeof useTransform>;
  readonly html: HTMLRendererHandle;
}

/** An actor whose element `key` does what `draw` says, as a game writes it. */
async function spawnPart(
  session: Session,
  key: string,
  place: SpawnPlace,
  draw = (html: HTMLRendererHandle, id: EntityId, _transform: Part["transform"]): void =>
    html.follow(id),
): Promise<Part> {
  const made: Part[] = [];
  const Actor = defineActor(() => {
    const id = useEntityId();
    const transform = useTransform();
    const html = useHTML("world", key);
    made.push({ id, transform, html });
    onStart(() => html.mount("<b>part</b>"));
    draw(html, id, transform);
  });
  await session.handle.engine.use(Actor.plugin);
  session.handle.engine.run(() => withCleanup(() => useActor(Actor).spawn(place)));
  const [part] = made;
  if (part === undefined) throw new Error(`no actor ${key}`);
  return part;
}

function slotOf(session: Session, key: string): HTMLElement {
  const slot = session.container.querySelector(`[data-gwen-slot="${key}"]`);
  if (!(slot instanceof HTMLElement)) throw new Error(`no slot ${key}`);
  return slot;
}

const NUMBER = "(-?[\\d.]+(?:e-?\\d+)?)";
const DRAWN = new RegExp(
  `^translate\\(${NUMBER}px, ${NUMBER}px\\)(?: rotate\\(${NUMBER}rad\\) scale\\(${NUMBER}, ${NUMBER}\\))?$`,
);

/** `[x, y, rotation, scaleX, scaleY]` of the drawn element, to 4 digits: the WASM holds 32-bit numbers. */
function drawn(session: Session, key: string): number[] {
  const text = slotOf(session, key).style.transform;
  const match = DRAWN.exec(text);
  if (match === null) throw new Error(`not a place: "${text}"`);
  const [, x, y, rotation = "0", scaleX = "1", scaleY = "1"] = match;
  return [x, y, rotation, scaleX, scaleY].map((part) => Math.round(Number(part) * 1e4) / 1e4);
}

const round = (value: number): number => Math.round(value * 1e4) / 1e4;

type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
/** The CSS matrix of `[x, y, rotation, scaleX, scaleY]`: two poses with the same one are the same picture. */
const matrixOf = ([x = 0, y = 0, turn = 0, scaleX = 1, scaleY = 1]: readonly number[]): Matrix => {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return [cos * scaleX, sin * scaleX, -sin * scaleY, cos * scaleY, x, y];
};
/** What `child` is in the world, under `parent`. */
const under = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f,
];
const near = (matrix: Matrix): string => matrix.map((part) => (Math.round(part * 100) / 100 + 0).toFixed(2)).join(" ");

describe.each([60, 0])("a followed element turns and scales with its actor, physicsHz %i", (physicsHz) => {
  it("an actor turned by 90 degrees and scaled by 2 and 3, about its own place", async () => {
    const session = await openSession({}, true, physicsHz);
    await spawnPart(session, "part", { at: [300, 200], rotation: QUARTER, scale: [2, 3] });
    await session.handle.advance(3, STEP);
    expect(drawn(session, "part")).toEqual([300, 200, round(QUARTER), 2, 3]);
    // The place of the actor is the corner of the slot: CSS turns about the centre of the slot otherwise.
    expect(slotOf(session, "part").style.transformOrigin).toBe("0 0");
  });

  it("under a parent that turns and scales: the pose in the world", async () => {
    const session = await openSession({}, true, physicsHz);
    const parent = await spawnPart(session, "parent", { at: [100, 50], rotation: QUARTER, scale: 2 });
    await spawnPart(session, "child", { at: [30, 0], rotation: 0.25, scale: 1.5, parent: { entityId: parent.id } });
    await session.handle.advance(3, STEP);
    expect(drawn(session, "child")).toEqual([100, 110, round(QUARTER + 0.25), 3, 3]);
    parent.transform.rotateTo(0);
    await session.handle.advance(3, STEP);
    expect(drawn(session, "child")).toEqual([160, 50, 0.25, 3, 3]);
  });

  it("under a parent that is mirrored: the child is mirrored with it, not turned upside down", async () => {
    const session = await openSession({}, true, physicsHz);
    const parent = await spawnPart(session, "parent", { at: [100, 50] });
    await spawnPart(session, "child", { at: [30, 10], rotation: 0.25, scale: 1.5, parent: { entityId: parent.id } });
    for (const [rotation, x, y] of [[0, -1, 1], [0, 1, -1], [0, 1, 1], [0.5, -2, 2], [0, 1, 1]] as const) {
      parent.transform.rotateTo(rotation);
      parent.transform.scaleTo(x, y);
      await session.handle.advance(3, STEP);
      const inWorld = under(matrixOf([100, 50, rotation, x, y]), matrixOf([30, 10, 0.25, 1.5, 1.5]));
      expect(near(matrixOf(drawn(session, "child")))).toEqual(near(inWorld));
    }
  });

  it("a change of the rotation alone, of one scale alone, then the way back, are drawn", async () => {
    const session = await openSession({}, true, physicsHz);
    const { transform } = await spawnPart(session, "part", { at: [300, 200] });
    const seen: number[][] = [];
    for (const change of [
      () => transform.rotateTo(0.5),
      () => transform.scaleTo(2, 1),
      () => transform.scaleTo(2, 4),
      () => transform.rotateTo(0),
      () => transform.scaleTo(-1, 1),
      () => transform.scaleTo(1),
    ]) {
      change();
      await session.handle.advance(3, STEP);
      seen.push(drawn(session, "part").slice(2));
    }
    expect(seen).toEqual([
      [0.5, 1, 1],
      [0.5, 2, 1],
      [0.5, 2, 4],
      [0, 2, 4],
      [0, -1, 1],
      [0, 1, 1],
    ]);
  });
});

describe("a followed element turns with the drawn pose of its place", () => {
  it("between two steps, the place, the rotation and the scale are at the same moment, under a parent too", async () => {
    const session = await openSession({}, true, 60);
    const parent = await spawnPart(session, "parent", { at: [0, 0] });
    await spawnPart(session, "child", { at: [0, 0], parent: { entityId: parent.id } });
    let step = 0;
    session.handle.engine.hooks.hook("engine:update", () => {
      step += 1;
      parent.transform.setPosition(step, 0);
      parent.transform.rotateTo(step / 10);
      parent.transform.scaleTo(1 + step);
    });
    await session.handle.advance(6, HALF_STEP);
    const pictures: number[][] = [];
    for (let picture = 0; picture < 6; picture += 1) {
      await session.handle.advance(1, HALF_STEP);
      pictures.push(drawn(session, "child"));
      expect(drawn(session, "parent")).toEqual(pictures.at(-1));
    }
    // x is the moment: the rotation and the scale are those of x, on every picture.
    expect(pictures).toEqual(pictures.map(([x = 0]) => [x, 0, round(x / 10), round(1 + x), round(1 + x)]));
    // Half of the pictures are between two steps.
    expect(pictures.filter(([x = 0]) => x % 1 === 0.5)).toHaveLength(3);
  });

  it("a teleport that turns too is a cut: no picture between the two poses", async () => {
    const session = await openSession({}, true, 60);
    const { transform } = await spawnPart(session, "part", { at: [0, 0] });
    await session.handle.advance(6, HALF_STEP);
    let done = false;
    session.handle.engine.hooks.hook("engine:update", () => {
      if (done) return;
      done = true;
      transform.teleport(500, 0);
      transform.rotateTo(1);
      transform.scaleTo(3);
    });
    const pictures = new Set<string>();
    for (let picture = 0; picture < 6; picture += 1) {
      await session.handle.advance(1, HALF_STEP);
      pictures.add(drawn(session, "part").join(" "));
    }
    expect([...pictures].filter((pose) => pose !== "0 0 0 1 1")).toEqual(["500 0 1 3 3"]);
  });

  it.each([[-1, 1], [1, -1], [-1, -1]])("at 144 pictures a second, an actor that runs and flips at %i, %i: it and its child are on one side or the other, never between", async (x, y) => {
    const session = await openSession({}, true, 60);
    const hero = await spawnPart(session, "hero", { at: [0, 50] });
    await spawnPart(session, "sword", { at: [20, 5], parent: { entityId: hero.id } });
    let step = 0;
    session.handle.engine.hooks.hook("engine:update", () => {
      step += 1;
      hero.transform.translate(5, 0);
      if (step % 7 === 0) hero.transform.scaleTo(...(step % 14 === 0 ? ([1, 1] as const) : ([x, y] as const)));
    });
    /** The picture: is the hero on its run, its matrix, then the one of the sword from the place of the hero. */
    const look = (): string => {
      if ([slotOf(session, "hero"), slotOf(session, "sword")].some((slot) => slot.style.visibility !== "")) return "hidden";
      const [a, b, c, d, left, top] = matrixOf(drawn(session, "hero"));
      const [e, f, g, h, at, down] = matrixOf(drawn(session, "sword"));
      // What the hook writes in a step is drawn in the next one: a glide of 5, or none when it is a flip.
      const end = Math.max(0, step - 1) * 5;
      const glide = round(end - left);
      const run = glide >= 0 && glide <= (end % 35 === 0 ? 0 : 5) ? "on its run" : `${glide} px off its run`;
      return `${run} | ${near([a, b, c, d, 0, top])} | ${near([e, f, g, h, at - left, down - top])}`;
    };
    await session.handle.advance(3, 1 / 144);
    const pictures: string[] = [];
    // 96 pictures are 40 steps, so 5 turns, each one at its own time between two steps.
    for (let picture = 0; picture < 96; picture += 1) {
      await session.handle.advance(1, 1 / 144);
      pictures.push(look());
    }
    const side = (scaleX: number, scaleY: number): string => {
      const own: Matrix = [scaleX, 0, 0, scaleY, 0, 0];
      return `on its run | ${near([scaleX, 0, 0, scaleY, 0, 50])} | ${near(under(own, [1, 0, 0, 1, 20, 5]))}`;
    };
    const [before, after] = [side(1, 1), side(x, y)];
    expect(pictures.filter((one, i) => one !== pictures[i - 1])).toEqual([before, after, before, after, before, after]);
  });

  it("an actor spawned turned is hidden, then turned: never seen straight", async () => {
    const session = await openSession({}, true, 60);
    await session.handle.advance(2, STEP);
    await spawnPart(session, "part", { at: [300, 200], rotation: 1, scale: 2 });
    const seen: string[] = [];
    for (let picture = 0; picture < 6; picture += 1) {
      const { visibility } = slotOf(session, "part").style;
      seen.push(visibility === "hidden" ? visibility : drawn(session, "part").join(" "));
      await session.handle.advance(1, HALF_STEP);
    }
    expect(seen.filter((look) => look !== "hidden" && look !== "300 200 1 2 2")).toEqual([]);
    expect(seen.at(-1)).toBe("300 200 1 2 2");
  });

  it("a turned actor that stands still writes nothing", async () => {
    const session = await openSession({}, true, 60);
    await spawnPart(session, "part", { at: [300, 200], rotation: 1, scale: 2 });
    await session.handle.advance(3, STEP);
    expect(drawn(session, "part")).toEqual([300, 200, 1, 2, 2]);
    const writes: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) writes.push(record.attributeName ?? "");
    });
    observer.observe(slotOf(session, "part"), { attributes: true });
    try {
      await session.handle.advance(6, HALF_STEP);
      await Promise.resolve();
    } finally {
      observer.disconnect();
    }
    expect(writes).toEqual([]);
  });
});

describe("a place written by the game has no rotation and no scale", () => {
  it("while following: the next picture gives them back, even when the place is the same", async () => {
    const session = await openSession({}, true, 60);
    const { html } = await spawnPart(session, "part", { at: [300, 200], rotation: 1, scale: 2 });
    await session.handle.advance(3, STEP);
    html.syncWorldPosition(300, 200);
    expect(drawn(session, "part")).toEqual([300, 200, 0, 1, 1]);
    await session.handle.advance(1, STEP);
    expect(drawn(session, "part")).toEqual([300, 200, 1, 2, 2]);
  });

  it("follow(null) keeps the last pose, then syncWorldPosition draws the element straight", async () => {
    const session = await openSession({}, true, 60);
    const { html } = await spawnPart(session, "part", { at: [300, 200], rotation: 1, scale: 2 });
    await session.handle.advance(3, STEP);
    html.follow(null);
    expect(drawn(session, "part")).toEqual([300, 200, 1, 2, 2]);
    html.syncWorldPosition(40, 30);
    await session.handle.advance(3, STEP);
    expect(drawn(session, "part")).toEqual([40, 30, 0, 1, 1]);
  });

  it("the cure of the docs: a label placed in onRender is at the place of the turned actor, straight", async () => {
    const session = await openSession({}, true, 60);
    const { transform } = await spawnPart(session, "label", { at: [0, 200], rotation: 1, scale: 2 }, (html, _id, at) =>
      onRender(() => html.syncWorldPosition(at.world.x, at.world.y)),
    );
    const body = await spawnPart(session, "body", { at: [0, 200], rotation: 1, scale: 2 });
    session.handle.engine.hooks.hook("engine:update", () => {
      transform.translate(1, 0);
      body.transform.translate(1, 0);
    });
    await session.handle.advance(6, HALF_STEP);
    const between: number[] = [];
    for (let picture = 0; picture < 4; picture += 1) {
      await session.handle.advance(1, HALF_STEP);
      const [x = 0, y = 0, ...turn] = drawn(session, "body");
      expect(turn).toEqual([1, 2, 2]);
      expect(drawn(session, "label")).toEqual([x, y, 0, 1, 1]);
      between.push(x % 1);
    }
    expect(between).toContain(0.5);
  });
});
