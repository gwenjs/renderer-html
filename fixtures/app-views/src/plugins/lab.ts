import { definePlugin } from "@gwenjs/kit/plugin";
import { writeViewportRect } from "@gwenjs/renderer-core";

/** The sides of a viewport across the cut, in pixels of the screen. */
export type Sides = readonly [from: number, to: number];

/** What the Playwright spec drives. */
export interface ViewsLab {
  /** Cuts the page in two, `main` then `right`, at this part of its width, or of its height. */
  cut(at: number, down: boolean): void;
  /** Adds this number of viewports that have no layer. */
  add(count: number): void;
  /** Gives each viewport a camera at (0, 0), or takes the cameras off. */
  film(on: boolean): void;
  /** What gwen gives to `main`, then to `right`. */
  given(down: boolean): Sides[];
}

declare global {
  interface Window {
    viewsLab?: ViewsLab;
  }
}

const IDS = ["main", "right"];

export default definePlugin(() => ({
  name: "views:lab",
  setup(engine) {
    const viewports = engine.inject("viewportManager");
    const cameras = engine.inject("cameraManager");
    const cut = (at: number, down: boolean): void => {
      const first = down ? { x: 0, y: 0, width: 1, height: at } : { x: 0, y: 0, width: at, height: 1 };
      viewports.set("main", first);
      viewports.set("right", down ? { ...first, y: at, height: 1 - at } : { ...first, x: at, width: 1 - at });
    };
    cut(0.5, false);
    window.viewsLab = {
      cut,
      add(count) {
        for (let i = 0; i < count; i += 1) viewports.set(`more-${i}`, { x: 0, y: 0, width: 0.3, height: 0.7 });
      },
      film(on) {
        cameras.clearFrame();
        for (const viewportId of on ? IDS : []) {
          cameras.set(viewportId, {
            worldTransform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
            projection: { type: "orthographic", zoom: 1, near: -1, far: 1 },
            viewportId,
            active: true,
            priority: 0,
          });
        }
      },
      given: (down) =>
        IDS.map((id) => {
          const rect = { x: 0, y: 0, width: 0, height: 0 };
          writeViewportRect(engine, id, rect);
          return down ? [rect.y, rect.y + rect.height] : [rect.x, rect.x + rect.width];
        }),
    };
  },
}));
