import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CoreErrorCodes, withCleanup } from "@gwenjs/core";
import { createEntityId, entityIndex, GwenError } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { HTMLRenderer } from "../src/html-renderer-service.js";
import { HTMLRendererPlugin } from "../src/html-plugin.js";
import {
  closeSessions,
  moveEachUpdate,
  openSession,
  slotTransform,
  spawnAt,
} from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

/** A handle of `layer` / `key` on the engine of `session`, with the presence of `follow` asserted first. */
function handleOn(session: Session, layer: string, key: string): HTMLRendererHandle {
  const [html] = session.handle.engine.run(() => withCleanup(() => useHTML(layer, key)));
  // The first assertion: an absent `follow` fails here and not on a TypeError.
  expect(typeof html.follow).toBe("function");
  return html;
}

const HZ_60 = 60;
const STEP_120 = 1 / 120;

/** The `style.transform` of the slot after each of `frames` frames of `dt`. */
async function transformsAfter(
  session: Session,
  layer: string,
  key: string,
  frames: number,
  dt: number,
): Promise<Array<string | undefined>> {
  const seen: Array<string | undefined> = [];
  for (let frame = 0; frame < frames; frame += 1) {
    await session.handle.advance(1, dt);
    seen.push(slotTransform(session.container, layer, key));
  }
  return seen;
}

describe("HTMLRendererHandle.follow through transform:2d (real engine)", () => {
  it("a following handle is placed at the interpolated pose at physicsHz 60 on a 120 Hz clock", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 0, 5);
    moveEachUpdate(session, id, 1);
    const html = handleOn(session, "world", "mover");
    html.follow(id);
    const seen = await transformsAfter(session, "world", "mover", 10, STEP_120);
    expect(seen).toEqual([
      "translate(0px, 5px)",
      "translate(0px, 5px)",
      "translate(0px, 5px)",
      "translate(0px, 5px)",
      "translate(0.5px, 5px)",
      "translate(1px, 5px)",
      "translate(1.5px, 5px)",
      "translate(2px, 5px)",
      "translate(2.5px, 5px)",
      "translate(3px, 5px)",
    ]);
  });

  it("the plugin declares requires transform:2d and reads poses only through it", () => {
    expect(HTMLRendererPlugin().requires?.services).toContain("transform:2d");
    const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .map((file) => ({ file, text: readFileSync(join("src", file), "utf8") }));
    const reads = sources
      .filter(({ text }) =>
        /readInterpolatedTransform2D|transforms2D|@gwenjs\/core\/internal/.test(text),
      )
      .map(({ file }) => file);
    expect(reads).toEqual([]);
  });

  it("a handle that does not follow keeps the syncWorldPosition transform", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 0);
    moveEachUpdate(session, id, 1);
    const follower = handleOn(session, "world", "follower");
    const fixed = handleOn(session, "world", "fixed");
    follower.follow(id);
    fixed.syncWorldPosition(40, 30);
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "fixed")).toBe("translate(40px, 30px)");
    expect(slotTransform(session.container, "world", "follower")).toBe("translate(1px, 0px)");
  });

  it("follow(null) stops the writes", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 0);
    moveEachUpdate(session, id, 1);
    const html = handleOn(session, "world", "a");
    html.follow(id);
    await session.handle.advance(6, STEP_120);
    html.follow(null);
    const stopped = slotTransform(session.container, "world", "a");
    expect(stopped).toBe("translate(1px, 0px)");
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe(stopped);
  });

  it("unmount stops the writes and removes the slot", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 0);
    moveEachUpdate(session, id, 1);
    const html = handleOn(session, "world", "a");
    html.follow(id);
    await session.handle.advance(6, STEP_120);
    html.unmount();
    expect(slotTransform(session.container, "world", "a")).toBeUndefined();
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBeUndefined();
  });

  it("entity:destroy stops the writes of that handle only", async () => {
    const session = await openSession({}, true, HZ_60);
    const gone = spawnAt(session, 0);
    const kept = spawnAt(session, 50);
    moveEachUpdate(session, gone, 1);
    moveEachUpdate(session, kept, 2);
    const goneHtml = handleOn(session, "world", "gone");
    const keptHtml = handleOn(session, "world", "kept");
    goneHtml.follow(gone);
    keptHtml.follow(kept);
    await session.handle.advance(6, STEP_120);
    const before = slotTransform(session.container, "world", "gone");
    expect(before).toBe("translate(1px, 0px)");
    session.handle.engine.destroyEntity(gone);
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "gone")).toBe(before);
    expect(slotTransform(session.container, "world", "kept")).toBe("translate(58px, 0px)");
  });

  it("following another entity moves the handle to it and the first one no longer drives it", async () => {
    const session = await openSession({}, true, HZ_60);
    const first = spawnAt(session, 0);
    const second = spawnAt(session, 100);
    moveEachUpdate(session, first, 1);
    const html = handleOn(session, "world", "a");
    html.follow(first);
    await session.handle.advance(6, STEP_120);
    html.follow(second);
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(100px, 0px)");
  });

  it("a failed follow keeps the previous entity followed", async () => {
    const session = await openSession({}, true, HZ_60);
    const first = spawnAt(session, 0);
    const dead = spawnAt(session, 100);
    session.handle.engine.destroyEntity(dead);
    moveEachUpdate(session, first, 1);
    const html = handleOn(session, "world", "a");
    html.follow(first);
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(1px, 0px)");
    let caught: unknown;
    try {
      html.follow(dead);
    } catch (error) {
      caught = error;
    }
    expect(caught instanceof GwenError ? caught.code : String(caught)).toBe(
      "CORE:TRANSFORM_REF_INVALID",
    );
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(4px, 0px)");
  });

  it("two engines move only their own handles", async () => {
    const a = await openSession({}, true, HZ_60);
    const b = await openSession({}, true, HZ_60);
    const idA = spawnAt(a, 0);
    const idB = spawnAt(b, 500);
    moveEachUpdate(a, idA, 1);
    const htmlA = handleOn(a, "world", "same");
    const htmlB = handleOn(b, "world", "same");
    htmlA.follow(idA);
    htmlB.follow(idB);
    await a.handle.advance(6, STEP_120);
    await b.handle.advance(6, STEP_120);
    expect(slotTransform(a.container, "world", "same")).toBe("translate(1px, 0px)");
    expect(slotTransform(b.container, "world", "same")).toBe("translate(500px, 0px)");
  });

  it("an unchanged pose writes no style.transform", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 7);
    const html = handleOn(session, "world", "still");
    html.follow(id);
    await session.handle.advance(3, STEP_120);
    const slot = session.container.querySelector('[data-gwen-slot="still"]');
    expect(slot instanceof HTMLElement ? slot.style.transform : "").toBe("translate(7px, 0px)");
    const writes: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) writes.push(record.attributeName ?? "");
    });
    if (slot instanceof HTMLElement) observer.observe(slot, { attributes: true });
    try {
      await session.handle.advance(6, STEP_120);
      await Promise.resolve();
    } finally {
      observer.disconnect();
    }
    expect(writes).toEqual([]);
  });

  it("a followed entity with no transform node leaves the slot untouched", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = session.handle.engine.createEntity();
    const html = handleOn(session, "world", "bare");
    html.follow(id);
    await session.handle.advance(6, STEP_120);
    expect(slotTransform(session.container, "world", "bare") ?? "").toBe("");
  });

  it("following a destroyed entity throws CORE:TRANSFORM_REF_INVALID with the reason dead-entity", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 0);
    session.handle.engine.destroyEntity(id);
    const html = handleOn(session, "world", "a");
    let caught: unknown;
    try {
      html.follow(id);
    } catch (error) {
      caught = error;
    }
    expect(caught instanceof GwenError ? caught.code : String(caught)).toBe(
      "CORE:TRANSFORM_REF_INVALID",
    );
    expect((caught as { reason?: string }).reason).toBe("dead-entity");
  });

  it("at physicsHz 0 a following handle is placed at the raw world pose after every frame", async () => {
    const session = await openSession({}, true, 0);
    const id = spawnAt(session, 0);
    moveEachUpdate(session, id, 1);
    const html = handleOn(session, "world", "a");
    html.follow(id);
    const slot = entityIndex(id);
    const frames: Array<[string | undefined, string]> = [];
    for (let frame = 0; frame < 4; frame += 1) {
      await session.handle.advance(1, 1 / 60);
      const raw = session.handle.bridge.engine().get_entity_world_x(slot);
      frames.push([slotTransform(session.container, "world", "a"), `translate(${raw}px, 0px)`]);
    }
    expect(frames.map(([placed]) => placed)).toEqual(frames.map(([, raw]) => raw));
    expect(frames.at(-1)?.[0]).toBe("translate(3px, 0px)");
  });

  it("a followed handle is placed again after its viewport is removed and added back and it is mounted again", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 7);
    const html = handleOn(session, "world", "a");
    html.follow(id);
    await session.handle.advance(3, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(7px, 0px)");
    const viewports = session.handle.engine.inject("viewportManager");
    viewports.remove("main");
    viewports.set("main", { x: 0, y: 0, width: 1, height: 1 });
    html.mount("again");
    await session.handle.advance(3, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(7px, 0px)");
  });

  it("follow on a standalone service without a transform reader throws a plugin dependency error", () => {
    const service = HTMLRenderer({ layers: { world: { order: 0, coordinate: "world" } } });
    const html = service.allocateHandle("world", "a");
    expect(typeof html.follow).toBe("function");
    let caught: unknown;
    try {
      html.follow(createEntityId(1, 0));
    } catch (error) {
      caught = error;
    }
    expect(caught instanceof GwenError ? caught.code : String(caught)).toBe(
      CoreErrorCodes.PLUGIN_DEPENDENCY_MISSING,
    );
    expect(caught instanceof GwenError ? caught.message : String(caught)).toContain(
      "HTMLRendererHandle.follow()",
    );
    expect(caught instanceof GwenError ? caught.message : String(caught)).toContain("transform:2d");
    expect(() => html.follow(null)).not.toThrow();
  });

  it("a manual syncWorldPosition on a following handle is overwritten by the next render", async () => {
    const session = await openSession({}, true, HZ_60);
    const id = spawnAt(session, 7);
    const html = handleOn(session, "world", "a");
    html.follow(id);
    await session.handle.advance(3, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(7px, 0px)");
    html.syncWorldPosition(40, 30);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(40px, 30px)");
    await session.handle.advance(1, STEP_120);
    expect(slotTransform(session.container, "world", "a")).toBe("translate(7px, 0px)");
  });
});
