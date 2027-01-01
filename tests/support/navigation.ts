/** A game of two levels, one navigation from the other: for the tests of the pictures of a navigation. */
import { onCleanup } from "#gwen/core";
import { defineScene, onEnter, onExit, onPreload, onTransitionExit, useScenes } from "#gwen/scene";
import { startScenes } from "@gwenjs/core/testing";
import type { GwenSceneOptions } from "@gwenjs/schema";
import { useHTML } from "../../src/composables/use-html.js";
import type { HTMLRendererPluginOptions } from "../../src/html-plugin.js";
import { camera, openSession, spawnAt } from "./host.js";
import type { Session } from "./host.js";

/** The gate of the game under test. Closed only once the game runs: neither its start nor its end waits. */
export const gate = { closed: false, free: (): void => {}, fail: (error: Error): void => void error };
export const held = (): Promise<void> | void => {
  if (gate.closed) return new Promise<void>((free, fail) => Object.assign(gate, { free, fail }));
};

export const HALF = { x: 0, y: 0, width: 0.5, height: 1 };
export const slotsOf = ({ container }: Session, layer: string): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(`[data-gwen-layer="renderer:html:${layer}"] [data-gwen-slot]`),
];
export const shows = ({ style, hidden }: HTMLElement): boolean => !hidden && style.visibility !== "hidden" && style.display !== "none";
/** What the browser paints of a layer now: the texts of the slots that are not hidden. */
export const texts = (session: Session, layer = "world"): string =>
  slotsOf(session, layer).filter(shows).map((slot) => slot.textContent).join(" ");
/** The browser paints when no promise is left to run. */
export const settle = () => new Promise((done) => setTimeout(done, 0));

/** Where a navigation from `meadow` to `cave` can wait for `held`. */
export type Wait = "onPreload" | "onTransitionExit" | "onExit" | "onEnter";

interface Asked {
  /** Where the navigation waits, and in which scene. */
  readonly wait?: readonly [Wait, string];
  /** The options of a scene, by its name. */
  readonly scenes?: Readonly<Record<string, GwenSceneOptions>>;
  readonly renderer?: Partial<HTMLRendererPluginOptions>;
  /** More to run in the factory of a scene. */
  readonly also?: (name: string, session: Session) => void;
  /** The scenes that draw. The first one starts. */
  readonly names?: readonly string[];
  /** Runs before the renderer is installed. */
  readonly first?: Parameters<typeof openSession>[4];
  readonly logger?: NonNullable<Parameters<typeof openSession>[3]>["logger"];
}

/**
 * A game on its scene `meadow`, with a scene `cave`, or the ones of `names`. Each one draws in its factory a wall that the
 * game places, a hero that follows an entity, and a text on the screen. Its camera is set in `onEnter`.
 * `empty` draws nothing, and `menu` is a modal overlay that writes "menu" in the world.
 */
export async function game({ wait, scenes = {}, renderer, also, names = ["meadow", "cave"], first, logger }: Asked = {}) {
  const session = await openSession(renderer, true, 60, { scenes: true, ...(logger && { logger }) }, first);
  const { engine } = session.handle;
  const scene = (name: string, x: number) =>
    defineScene(
      name,
      () => {
        const id = spawnAt(session, x);
        onCleanup(() => engine.destroyEntity(id));
        const wall = useHTML("world", "wall");
        wall.mount(`${name}:wall`);
        wall.syncWorldPosition(x, 0);
        const hero = useHTML("world", "hero");
        hero.mount(`${name}:hero`);
        hero.follow(id);
        useHTML("hud", "score").mount(`${name}:score`);
        if (wait?.[1] === name) ({ onPreload, onTransitionExit, onExit, onEnter })[wait[0]](held);
        onEnter(() => engine.inject("cameraManager").set("main", camera(x, 0)));
        also?.(name, session);
      },
      scenes[name] ?? {},
    );
  const menu = defineScene("menu", () => {
    const title = useHTML("world", "title");
    title.mount("menu");
    title.syncWorldPosition(1, 1);
  }, { overlay: "modal" });
  const all = [...names.map((name, i) => scene(name, 100 + 400 * i)), defineScene("empty", () => {}, scenes.empty ?? {}), menu];
  await startScenes(engine, (registry) => all.forEach((one) => registry.register(one)), "meadow");
  await session.handle.advance(4, 1 / 60);
  gate.closed = true;
  const nav = engine.run(() => useScenes());
  /** What `look` reads on the next `count` pictures, at `fps`. A navigation just asked has started. */
  const pictures = async (count: number, look = () => texts(session), fps = 60): Promise<string[]> => {
    const seen: string[] = [];
    await settle();
    for (let i = 0; i < count; i += 1) {
      await session.handle.advance(1, 1 / fps);
      await settle();
      seen.push(look());
    }
    return seen;
  };
  return { session, engine, nav, pictures };
}

export const [MEADOW, CAVE] = ["meadow:wall meadow:hero", "cave:wall cave:hero"];
/** `seen` without the pictures that are like the one before. */
export const changes = (seen: readonly string[]): string[] => seen.filter((one, i) => one !== seen[i - 1]);
