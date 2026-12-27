// A followed element is never drawn away from its actor (#56), DOM level. Real engine, real render host, real plugin.
import { afterEach, describe, expect, it } from "vitest";
import { withCleanup } from "#gwen/core";
import { entityIndex } from "@gwenjs/schema";
import type { EntityId } from "@gwenjs/schema";
import { useHTML } from "../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../src/html-handle.js";
import { closeSessions, openSession, spawnAt } from "./support/host.js";
import type { Session } from "./support/host.js";

afterEach(closeSessions);

const DT = 1 / 60;
const POSE = "translate(300px, 200px)";
const LAYERS = ["hud", "world"] as const;

function handleOn(session: Session, layer: string, key: string): HTMLRendererHandle {
  const [html] = session.handle.engine.run(() => withCleanup(() => useHTML(layer, key)));
  return html;
}

/** What a paint would show of slot `key` now: "absent", "hidden", or its transform ("untouched" when none). */
function look(session: Session, layer: string, key: string): string {
  const slot = session.container.querySelector(
    `[data-gwen-layer="renderer:html:${layer}"] [data-gwen-slot="${key}"]`,
  );
  if (!(slot instanceof HTMLElement)) return "absent";
  if (slot.style.display === "none" || slot.style.visibility === "hidden") return "hidden";
  return slot.style.transform === "" ? "untouched" : slot.style.transform;
}

/** The looks after `frames` frames, one frame each. */
async function looksAfter(session: Session, layer: string, key: string, frames: number): Promise<string[]> {
  const seen: string[] = [];
  for (let frame = 0; frame < frames; frame += 1) {
    await session.handle.advance(1, DT);
    seen.push(look(session, layer, key));
  }
  return seen;
}

/** A game already running (camera drawn, two frames done) with an actor spawned in the middle. */
async function runningGame(physicsHz?: number): Promise<{ session: Session; id: EntityId }> {
  const session = await openSession({}, true, physicsHz);
  await session.handle.advance(2, DT);
  return { session, id: spawnAt(session, 300, 200) };
}

/**
 * The first frame of an actor spawned in the middle of a game: `setup` runs in `engine:update`, as a
 * system does, and the look is read after the frame, as the browser paints it.
 */
async function spawnInFrame(
  session: Session,
  layer: string,
  key: string,
  setup: (html: HTMLRendererHandle, id: EntityId) => void,
): Promise<string> {
  const html = handleOn(session, layer, key);
  await inFrame(session, () => setup(html, spawnAt(session, 300, 200)));
  return look(session, layer, key);
}

/** One frame in which `run` happens in `engine:update`, as the code of a system does. */
async function inFrame(session: Session, run: () => void): Promise<void> {
  let done = false;
  session.handle.engine.hooks.hook("engine:update", () => {
    if (done) return;
    done = true;
    run();
  });
  await session.handle.advance(1, DT);
}

/** Every look is "hidden" or the pose: never the slot drawn at its untouched place. */
function neverAway(seen: string[]): string[] {
  return seen.filter((one) => one !== "hidden" && one !== POSE);
}

describe("follow of an actor with no pose yet", () => {
  for (const layer of LAYERS) {
    it(`mount then follow in a ${layer} layer: hidden from follow, never away, then at the pose`, async () => {
      const { session, id } = await runningGame();
      const html = handleOn(session, layer, "enemy");
      html.mount("<b>e</b>");
      html.follow(id);
      expect(look(session, layer, "enemy")).toBe("hidden");
      const seen = await looksAfter(session, layer, "enemy", 4);
      expect(neverAway(seen)).toEqual([]);
      expect(seen.at(-1)).toBe(POSE);
    });

    it(`follow then mount in a ${layer} layer: hidden from follow, never away, then at the pose`, async () => {
      const { session, id } = await runningGame();
      const html = handleOn(session, layer, "enemy");
      html.follow(id);
      html.mount("<b>e</b>");
      expect(look(session, layer, "enemy")).toBe("hidden");
      const seen = await looksAfter(session, layer, "enemy", 4);
      expect(neverAway(seen)).toEqual([]);
      expect(seen.at(-1)).toBe(POSE);
    });
  }

  for (const layer of LAYERS) {
    it(`an actor spawned in an update, in a ${layer} layer, is not drawn away on the frames that follow`, async () => {
      const session = await openSession();
      await session.handle.advance(2, DT);
      const first = await spawnInFrame(session, layer, "enemy", (html, id) => {
        html.mount("<b>e</b>");
        html.follow(id);
      });
      const seen = [first, ...(await looksAfter(session, layer, "enemy", 3))];
      expect(neverAway(seen)).toEqual([]);
      expect(seen.at(-1)).toBe(POSE);
    });
  }

  it("at physicsHz 0 an actor spawned in an update is never away either", async () => {
    const session = await openSession({}, true, 0);
    await session.handle.advance(2, DT);
    const first = await spawnInFrame(session, "hud", "enemy", (html, id) => {
      html.mount("<b>e</b>");
      html.follow(id);
    });
    const seen = [first, ...(await looksAfter(session, "hud", "enemy", 3))];
    expect(neverAway(seen)).toEqual([]);
    expect(seen.at(-1)).toBe(POSE);
  });

  it("follow before the transform node exists, in the same update, is never away", async () => {
    const session = await openSession();
    await session.handle.advance(2, DT);
    const html = handleOn(session, "hud", "late");
    await inFrame(session, () => {
      const id = session.handle.engine.createEntity();
      html.mount("<b>e</b>");
      html.follow(id);
      session.handle.bridge.engine().add_entity_transform(entityIndex(id), 300, 200, 0, 1, 1);
    });
    const seen = [look(session, "hud", "late"), ...(await looksAfter(session, "hud", "late", 3))];
    expect(neverAway(seen)).toEqual([]);
    expect(seen.at(-1)).toBe(POSE);
  });

  it("setVisible(false) during the wait stays hidden after the first pose", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    html.setVisible(false);
    const seen = await looksAfter(session, "hud", "enemy", 4);
    expect(seen).toEqual(["hidden", "hidden", "hidden", "hidden"]);
    html.setVisible(true);
    expect(look(session, "hud", "enemy")).toBe(POSE);
  });

  it("setVisible(true) during the wait does not show the element away from its actor", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.setVisible(false);
    html.follow(id);
    html.setVisible(true);
    expect(look(session, "hud", "enemy")).toBe("hidden");
    const seen = await looksAfter(session, "hud", "enemy", 4);
    expect(neverAway(seen)).toEqual([]);
    expect(seen.at(-1)).toBe(POSE);
  });

  it("syncWorldPosition during the wait gives a place: it is shown there, then at the pose", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    html.syncWorldPosition(10, 20);
    expect(look(session, "hud", "enemy")).toBe("translate(10px, 20px)");
    const seen = await looksAfter(session, "hud", "enemy", 4);
    expect(seen.filter((one) => one !== "translate(10px, 20px)" && one !== POSE)).toEqual([]);
    expect(seen.at(-1)).toBe(POSE);
  });

  it("syncWorldPosition before follow is drawn there, never hidden", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.syncWorldPosition(10, 20);
    html.follow(id);
    expect(look(session, "hud", "enemy")).toBe("translate(10px, 20px)");
    const seen = await looksAfter(session, "hud", "enemy", 4);
    expect(seen.filter((one) => one !== "translate(10px, 20px)" && one !== POSE)).toEqual([]);
    expect(seen.at(-1)).toBe(POSE);
  });

  it("an element that follows nothing is drawn at once, untouched", async () => {
    const { session } = await runningGame();
    const html = handleOn(session, "hud", "plain");
    html.mount("<b>e</b>");
    expect(look(session, "hud", "plain")).toBe("untouched");
    expect(await looksAfter(session, "hud", "plain", 2)).toEqual(["untouched", "untouched"]);
  });

  it("follow(null) during the wait leaves the element drawn, not stuck hidden", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    html.follow(null);
    expect(look(session, "hud", "enemy")).toBe("untouched");
    expect(await looksAfter(session, "hud", "enemy", 3)).toEqual(["untouched", "untouched", "untouched"]);
  });

  it("follow(other) during the wait ends at the pose of the other", async () => {
    const { session, id } = await runningGame();
    const other = spawnAt(session, 50, 60);
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    html.follow(other);
    expect(look(session, "hud", "enemy")).toBe("hidden");
    const seen = await looksAfter(session, "hud", "enemy", 4);
    expect(seen.filter((one) => one !== "hidden" && one !== "translate(50px, 60px)")).toEqual([]);
    expect(seen.at(-1)).toBe("translate(50px, 60px)");
  });

  it("unmount then follow hides the new slot until the pose", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    expect(look(session, "hud", "enemy")).toBe(POSE);
    html.unmount();
    const second = spawnAt(session, 70, 80);
    html.follow(second);
    html.mount("<b>e</b>");
    expect(look(session, "hud", "enemy")).toBe("hidden");
    const seen = await looksAfter(session, "hud", "enemy", 4);
    expect(seen.filter((one) => one !== "hidden" && one !== "translate(70px, 80px)")).toEqual([]);
    expect(seen.at(-1)).toBe("translate(70px, 80px)");
  });

  it("an entity destroyed during the wait leaves no element stuck hidden", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    session.handle.engine.destroyEntity(id);
    const seen = await looksAfter(session, "hud", "enemy", 3);
    expect(seen.at(-1)).toBe("untouched");
  });

  it("an entity with no transform node ends drawn as before, not stuck hidden", async () => {
    const session = await openSession();
    await session.handle.advance(2, DT);
    const id = session.handle.engine.createEntity();
    const html = handleOn(session, "hud", "bare");
    html.mount("<b>e</b>");
    html.follow(id);
    const seen = await looksAfter(session, "hud", "bare", 3);
    expect(seen.at(-1)).toBe("untouched");
  });

  it("a second follow of the same entity on a placed handle does not hide it again", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    html.follow(id);
    expect(look(session, "hud", "enemy")).toBe(POSE);
  });

  it("a placed handle that follows another entity is never hidden", async () => {
    const { session, id } = await runningGame();
    const other = spawnAt(session, 50, 60);
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    html.follow(other);
    expect(look(session, "hud", "enemy")).toBe(POSE);
  });

  it("two engines: each element waits for its own actor", async () => {
    const a = await runningGame();
    const b = await runningGame();
    const htmlA = handleOn(a.session, "hud", "enemy");
    const htmlB = handleOn(b.session, "hud", "enemy");
    htmlA.mount("<b>e</b>");
    htmlB.mount("<b>e</b>");
    htmlA.follow(a.id);
    expect(look(a.session, "hud", "enemy")).toBe("hidden");
    expect(look(b.session, "hud", "enemy")).toBe("untouched");
    await a.session.handle.advance(4, DT);
    expect(look(a.session, "hud", "enemy")).toBe(POSE);
    expect(look(b.session, "hud", "enemy")).toBe("untouched");
  });

  it("a handle placed by a pose that follows an actor with no pose yet is not drawn at the old place", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    expect(look(session, "hud", "enemy")).toBe(POSE);
    await inFrame(session, () => html.follow(spawnAt(session, 70, 80)));
    const seen = [look(session, "hud", "enemy"), ...(await looksAfter(session, "hud", "enemy", 3))];
    expect(seen.filter((one) => one !== "hidden" && one !== "translate(70px, 80px)")).toEqual([]);
    expect(seen.at(-1)).toBe("translate(70px, 80px)");
  });

  it("follow(null) then follow of an actor with no pose yet is not drawn at the old place", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    html.follow(null);
    await inFrame(session, () => html.follow(spawnAt(session, 70, 80)));
    const seen = [look(session, "hud", "enemy"), ...(await looksAfter(session, "hud", "enemy", 3))];
    expect(seen.filter((one) => one !== "hidden" && one !== "translate(70px, 80px)")).toEqual([]);
    expect(seen.at(-1)).toBe("translate(70px, 80px)");
  });

  it("a place written by the game after a pose stays shown when the next actor has no pose yet", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "enemy");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    html.follow(null);
    html.syncWorldPosition(10, 20);
    await inFrame(session, () => html.follow(spawnAt(session, 70, 80)));
    expect(look(session, "hud", "enemy")).toBe("translate(10px, 20px)");
  });

  it("two handles on one slot: a place written through one is not hidden by a follow of the other", async () => {
    const { session, id } = await runningGame();
    const a = handleOn(session, "hud", "shared");
    const b = handleOn(session, "hud", "shared");
    a.mount("<b>e</b>");
    a.syncWorldPosition(10, 20);
    b.follow(id);
    expect(look(session, "hud", "shared")).toBe("translate(10px, 20px)");
  });

  it("a handle placed by a pose whose next actor has the very same first pose is shown, not hidden for ever", async () => {
    const { session, id } = await runningGame();
    const html = handleOn(session, "hud", "coin");
    html.mount("<b>e</b>");
    html.follow(id);
    await session.handle.advance(4, DT);
    expect(look(session, "hud", "coin")).toBe(POSE);
    await inFrame(session, () => html.follow(spawnAt(session, 300, 200)));
    const seen = [look(session, "hud", "coin"), ...(await looksAfter(session, "hud", "coin", 5))];
    expect(neverAway(seen)).toEqual([]);
    expect(seen.at(-1)).toBe(POSE);
  });
});
