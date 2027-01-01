import { expect } from "vitest";
import { createRealEngine } from "@gwenjs/core/testing";
import type { CreateRealEngineOptions, RealEngineHandle } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import { entityIndex } from "@gwenjs/schema";
import type { CameraState, EntityId } from "@gwenjs/schema";
import { HTMLRendererPlugin } from "../../src/html-plugin.js";
import type { HTMLRendererPluginOptions } from "../../src/html-plugin.js";

export interface Session {
  readonly handle: RealEngineHandle;
  readonly container: HTMLElement;
}

const open: Session[] = [];

export const LAYERS: HTMLRendererPluginOptions["layers"] = {
  world: { order: 10, coordinate: "world", viewportId: "main" },
  hud: { order: 100, viewportId: "main" },
};

/** One real engine on the real render host and screen plugin (800 x 600, or another width), no fake. */
export async function openSession(
  options: Partial<HTMLRendererPluginOptions> = {},
  host = true,
  physicsHz?: number,
  engineOptions: Pick<CreateRealEngineOptions, "logger" | "scenes"> = {},
  /** Runs before a plugin is installed: a hook made here is told before the renderer. */
  first?: (engine: RealEngineHandle["engine"]) => void,
  width = 800,
): Promise<Session> {
  const handle = await createRealEngine({
    variant: "light",
    maxEntities: 64,
    debug: true,
    ...(physicsHz !== undefined ? { physicsHz } : {}),
    ...engineOptions,
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const session: Session = { handle, container };
  open.push(session);
  first?.(handle.engine);
  if (!host) return session;
  await handle.engine.use(RenderHostPlugin({ container }));
  await handle.engine.use(
    ScreenPlugin({ sizeProvider: MockSizeProvider({ width, height: 600 }) }),
  );
  // An assertion, so a plugin that cannot install fails the test on a message and not on a throw.
  await expect(
    handle.engine.use(HTMLRendererPlugin({ layers: LAYERS, ...options })),
  ).resolves.toBeUndefined();
  return session;
}

/** The layers of the page from the back to the front: by `z-index`, then by place in the page. */
export function painted({ container }: Session): string[] {
  return [...container.querySelectorAll<HTMLElement>("[data-gwen-layer]")]
    .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))
    .map((el) => el.dataset.gwenLayer?.replace("renderer:html:", "") ?? "");
}

/** Dispose every engine and remove every container the test opened. */
export async function closeSessions(): Promise<void> {
  const sessions = open.splice(0).reverse();
  let first: unknown;
  for (const session of sessions) {
    try {
      await session.handle.dispose();
    } catch (error) {
      first ??= error;
    }
    session.container.remove();
  }
  if (first !== undefined) throw first;
}

export function camera(
  x: number,
  y: number,
  zoom = 1,
  active = true,
  viewportId = "main",
): CameraState {
  return {
    worldTransform: { position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    projection: { type: "orthographic", zoom, near: -1, far: 1 },
    viewportId,
    active,
    priority: 0,
  };
}

/** The same camera, turned by `z` radians. */
export const turned = (state: CameraState, z: number): CameraState => ({
  ...state,
  worldTransform: { ...state.worldTransform, rotation: { x: 0, y: 0, z } },
});

/** The inner (camera transform) element of a world layer. */
export function inner(container: HTMLElement, layer: string): HTMLElement {
  const outer = container.querySelector(`[data-gwen-layer="renderer:html:${layer}"]`);
  const element = outer?.firstElementChild;
  if (!(element instanceof HTMLElement)) throw new Error(`no layer ${layer}`);
  return element;
}

/** A live entity with a transform node at `x`, on the real wasm bridge of the engine. */
export function spawnAt(session: Session, x: number, y = 0): EntityId {
  const id = session.handle.engine.createEntity();
  session.handle.bridge.engine().add_entity_transform(entityIndex(id), x, y, 0, 1, 1);
  return id;
}

/** Moves the entity by `dx` on every `engine:update` (one fixed step at `physicsHz` 60). */
export function moveEachUpdate(session: Session, id: EntityId, dx: number): void {
  const slot = entityIndex(id);
  session.handle.engine.hooks.hook("engine:update", () => {
    session.handle.bridge.engine().translate_entity(slot, dx, 0);
  });
}

/** The `style.transform` of the slot `key` of `layer`, or `undefined` when the slot is not in the DOM. */
export function slotTransform(container: HTMLElement, layer: string, key: string): string | undefined {
  const slot = container.querySelector(
    `[data-gwen-layer="renderer:html:${layer}"] [data-gwen-slot="${key}"]`,
  );
  return slot instanceof HTMLElement ? slot.style.transform : undefined;
}
