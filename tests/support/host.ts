import { expect } from "vitest";
import { createRealEngine } from "@gwenjs/core/testing";
import type { RealEngineHandle } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";
import type { CameraState } from "@gwenjs/schema";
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

/** One real engine on the real render host and screen plugin (800 x 600), no fake. */
export async function openSession(
  options: Partial<HTMLRendererPluginOptions> = {},
  host = true,
): Promise<Session> {
  const handle = await createRealEngine({ variant: "light", maxEntities: 64, debug: true });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const session: Session = { handle, container };
  open.push(session);
  if (!host) return session;
  await handle.engine.use(RenderHostPlugin({ container }));
  await handle.engine.use(
    ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 800, height: 600 }) }),
  );
  // An assertion, so a plugin that cannot install fails the test on a message and not on a throw.
  await expect(
    handle.engine.use(HTMLRendererPlugin({ layers: LAYERS, ...options })),
  ).resolves.toBeUndefined();
  return session;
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

export function camera(x: number, y: number, zoom = 1, active = true): CameraState {
  return {
    worldTransform: { position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    projection: { type: "orthographic", zoom, near: -1, far: 1 },
    viewportId: "main",
    active,
    priority: 0,
  };
}

/** The inner (camera transform) element of a world layer. */
export function inner(container: HTMLElement, layer: string): HTMLElement {
  const outer = container.querySelector(`[data-gwen-layer="renderer:html:${layer}"]`);
  const element = outer?.firstElementChild;
  if (!(element instanceof HTMLElement)) throw new Error(`no layer ${layer}`);
  return element;
}
