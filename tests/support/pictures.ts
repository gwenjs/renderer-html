/** What the pictures of a game show of one followed element: for the tests of a held simulation. */
import { expect } from "vitest";
import { withCleanup } from "#gwen/core";
import { defineActor, onStart, useEntityId, useTransform } from "#gwen/actor";
import type { EntityId } from "@gwenjs/schema";
import { useHTML } from "../../src/composables/use-html.js";
import type { HTMLRendererHandle } from "../../src/html-handle.js";
import { openSession, spawnAt } from "./host.js";
import type { Session } from "./host.js";

export const DT = 1 / 60;
export const POSE = "translate(300px, 200px)";
/** Drawn, not placed: the origin of the layer. */
export const ORIGIN = "untouched";
export const HIDDEN = "hidden";

/** What a paint would show of slot `key` now, with no render in between. */
export function look(session: Session, key = "enemy"): string {
  const slot = session.container.querySelector(`[data-gwen-slot="${key}"]`);
  if (!(slot instanceof HTMLElement)) return "absent";
  if (slot.style.display === "none" || slot.style.visibility === "hidden") return HIDDEN;
  return slot.style.transform === "" ? ORIGIN : slot.style.transform;
}

/** The looks of `count` pictures of `dt` seconds. */
export async function pictures(session: Session, count: number, dt = DT, key = "enemy"): Promise<string[]> {
  const seen: string[] = [];
  for (let at = 0; at < count; at += 1) {
    await session.handle.advance(1, dt);
    seen.push(look(session, key));
  }
  return seen;
}

/** Every look is the pose: never hidden, never at another place. */
export function expectPlaced(seen: readonly string[], pose = POSE): void {
  expect(seen).toEqual(seen.map(() => pose));
}

/** An actor that mounts the element in `layer` and follows itself. */
export function defineShot(layer: string, key = "enemy") {
  return defineActor(() => {
    const id = useEntityId();
    useTransform();
    const html = useHTML(layer, key);
    onStart(() => {
      html.mount("<b>e</b>");
      html.follow(id);
    });
  });
}

/** A mounted element of a running game. It follows nothing yet. */
export async function openGame(physicsHz = 60, layer = "hud") {
  const session = await openSession({}, true, physicsHz);
  await session.handle.advance(2, DT);
  const [html] = session.handle.engine.run(() => withCleanup(() => useHTML(layer, "enemy")));
  html.mount("<b>e</b>");
  return { session, html, time: session.handle.engine.time };
}

/** Follow an actor spawned now at `x`, `y`: it has no pose yet. */
export function followNew(session: Session, html: HTMLRendererHandle, x = 300, y = 200): EntityId {
  const id = spawnAt(session, x, y);
  html.follow(id);
  return id;
}

/** The look after one picture in which `run` happens in `engine:update`, as the code of a system does. */
export async function inUpdate(session: Session, run: () => void): Promise<string> {
  let done = false;
  session.handle.engine.hooks.hook("engine:update", () => {
    if (!done) run();
    done = true;
  });
  await session.handle.advance(1, DT);
  return look(session);
}
