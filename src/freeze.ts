/**
 * @file `freezeCoveredUi`: the animations under a modal overlay that asks for it stop, and resume
 * where they stopped when it closes.
 *
 * A layer root is frozen while it holds a `useHTML` slot of a scene under the top modal that asks
 * (`freezeCoveredUi` of the scene, else the module default). The root gets a class: one style
 * rule pauses the CSS animations of everything under it. The running Web Animations under it are
 * paused, and only those are played again. CSS transitions cannot be paused: they go on.
 * Reached only behind the module flag `__GWEN_HTML_FREEZE_COVERED__`.
 */

import type { GwenSceneName, SceneStackEntry } from "@gwenjs/schema";

/** The class of a frozen layer root. */
export const FROZEN_CLASS = "gwen-html-frozen";

/** Per renderer service: layer name, then scene name, then the live `useHTML` handles. */
const owners = new WeakMap<object, Map<string, Map<GwenSceneName, number>>>();

/** Count one handle of `scene` on `layer`. Returns the function that uncounts it. */
export function ownLayer(service: object, layer: string, scene: GwenSceneName): () => void {
  let layers = owners.get(service);
  if (layers === undefined) owners.set(service, (layers = new Map()));
  let scenes = layers.get(layer);
  if (scenes === undefined) layers.set(layer, (scenes = new Map()));
  const counts = scenes;
  counts.set(scene, (counts.get(scene) ?? 0) + 1);
  return () => {
    const left = (counts.get(scene) ?? 1) - 1;
    if (left > 0) counts.set(scene, left);
    else counts.delete(scene);
  };
}

/** True for an animation the style rule does not reach: one from `element.animate()`. */
function scripted(animation: Animation): boolean {
  if (typeof CSSAnimation !== "undefined" && animation instanceof CSSAnimation) return false;
  return !(typeof CSSTransition !== "undefined" && animation instanceof CSSTransition);
}

/** The scenes under the top modal that asks for the freeze. */
function frozenScenes(entries: readonly SceneStackEntry[], byDefault: boolean): Set<GwenSceneName> {
  let top = 0;
  entries.forEach((entry, index) => {
    if (entry.kind === "modal" && (entry.options.freezeCoveredUi ?? byDefault)) top = index;
  });
  return new Set(entries.slice(0, top).map((entry) => entry.name));
}

/** Freezes the layer roots of one renderer service: `apply` at `scene:stack`, `release` at teardown. */
export function createFreezer(
  service: object,
  rootOf: (layer: string) => HTMLElement | undefined,
  byDefault: boolean,
) {
  /** Each frozen root and the Web Animations this code paused under it. */
  const frozen = new Map<HTMLElement, Animation[]>();
  const thaw = (root: HTMLElement): void => {
    root.classList.remove(FROZEN_CLASS);
    for (const animation of frozen.get(root) ?? []) {
      if (animation.playState === "paused") animation.play();
    }
    frozen.delete(root);
  };
  return {
    release(): void {
      for (const root of frozen.keys()) thaw(root);
    },
    apply(entries: readonly SceneStackEntry[]): void {
      const scenes = frozenScenes(entries, byDefault);
      const wanted = new Set<HTMLElement>();
      for (const [layer, counts] of owners.get(service) ?? []) {
        const root = rootOf(layer);
        if (root !== undefined && [...counts.keys()].some((scene) => scenes.has(scene))) {
          wanted.add(root);
        }
      }
      for (const root of frozen.keys()) if (!wanted.has(root)) thaw(root);
      for (const root of wanted) {
        if (frozen.has(root)) continue;
        const doc = root.ownerDocument;
        if (doc.getElementById(FROZEN_CLASS) === null) {
          const style = doc.createElement("style");
          style.id = FROZEN_CLASS;
          // Not inherited, hence `*`. `!important`: a game sets `animation` inline.
          style.textContent = `.${FROZEN_CLASS} * { animation-play-state: paused !important; }`;
          doc.head.appendChild(style);
        }
        root.classList.add(FROZEN_CLASS);
        const running = root
          .getAnimations({ subtree: true })
          .filter((animation) => scripted(animation) && animation.playState === "running");
        for (const animation of running) animation.pause();
        frozen.set(root, running);
      }
    },
  };
}
