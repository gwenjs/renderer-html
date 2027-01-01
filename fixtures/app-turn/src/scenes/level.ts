import { readCameraPose, screenToWorld, useCameraManager, writeCameraViews } from "@gwenjs/renderer-core";
import { useActor } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene, onEnter } from "#gwen/scene";
import { onRender } from "#gwen/system";
import { useHTML } from "@gwenjs/renderer-html";
import { Drawn, mark } from "../actors/shape.js";
import { type Shape, SHAPES } from "../shapes.js";

interface Camera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly angle: number;
}

interface TurnLab {
  /** One camera: the viewport `main` is the whole game. Two: the game is cut in the middle. */
  film(main: Camera, right?: Camera): void;
  /** The same shapes in a 2D canvas, by the matrices that gwen gives to renderer-canvas: a `data:` url. */
  reference(): string;
  /** The world point of `main` under a point of the game. */
  worldAt(x: number, y: number): readonly [x: number, y: number];
}

declare global {
  interface Window {
    turnLab?: TurnLab;
  }
}

const IDS = ["main", "right"] as const;

export const Level = defineScene("level", () => {
  const engine = useEngine();
  const actors = useActor(Drawn);
  const cameras = useCameraManager();
  const viewports = engine.inject("viewportManager");
  mark("world", SHAPES.placed).syncWorldPosition(...SHAPES.placed.at);
  mark("far", SHAPES.far).syncWorldPosition(...SHAPES.far.at);
  mark("right", SHAPES.right).syncWorldPosition(...SHAPES.right.at);
  const still = '<div style="position:absolute;left:4px;top:6px;width:20px;height:10px;background:#000"></div>';
  useHTML("screen", "still").mount(still);
  // As the page `html-handle` says it for a label.
  const text = Object.assign(document.createElement("div"), { id: "straight" });
  text.style.cssText = "width:20px;height:10px";
  const label = useHTML("world", "label");
  label.mount(text);
  label.syncWorldPosition(30, 40);
  onRender(() => {
    const camera = cameras.get("main");
    if (camera) text.style.rotate = `${readCameraPose(engine, camera)[5]}rad`;
  });

  const views = IDS.map((viewportId) => ({
    viewportId,
    eye: "none" as const,
    viewMatrix: new Float32Array(16),
    projectionMatrix: new Float32Array(16),
    pixelRect: { x: 0, y: 0, width: 0, height: 0 },
  }));
  const filmed = new Map<string, Camera>();

  /** As renderer-canvas draws one look in one view. */
  const draw = (context: CanvasRenderingContext2D, shape: Shape, viewportId: string): void => {
    const view = views.find((one) => one.viewportId === viewportId);
    const camera = filmed.get(viewportId);
    if (view === undefined || camera === undefined) return;
    const { viewMatrix: v, projectionMatrix: p, pixelRect: rect } = view;
    const [across, down] = [((p[0] ?? 0) * rect.width) / 2, (-(p[5] ?? 0) * rect.height) / 2];
    context.save();
    context.beginPath();
    context.rect(rect.x, rect.y, rect.width, rect.height);
    context.clip();
    context.translate(rect.x + rect.width / 2, rect.y + rect.height / 2);
    context.transform(
      ...[across * (v[0] ?? 0), down * (v[1] ?? 0), across * (v[4] ?? 0), down * (v[5] ?? 0)] as const,
      ...[across * (v[12] ?? 0), down * (v[13] ?? 0)] as const,
    );
    // A layer with a parallax sees a camera at `camera * parallax`.
    const [px, py] = shape.parallax ?? [1, 1];
    context.translate(camera.x * (1 - px) + shape.at[0], camera.y * (1 - py) + shape.at[1]);
    context.rotate(shape.rotation ?? 0);
    context.fillStyle = shape.color;
    context.fillRect(-shape.size[0] / 2, -shape.size[1] / 2, ...shape.size);
    context.restore();
  };

  onEnter(() => {
    for (const as of ["look", "followed"] as const) {
      const { at, rotation } = SHAPES[as];
      actors.spawn({ as }, { at: [at[0], at[1]], rotation });
    }
    window.turnLab = {
      film(main, right) {
        const width = right ? 0.5 : 1;
        viewports.set("main", { x: 0, y: 0, width, height: 1 });
        if (right) viewports.set("right", { x: width, y: 0, width, height: 1 });
        for (const [at, camera] of [main, right].entries()) {
          const viewportId = IDS[at];
          if (camera === undefined || viewportId === undefined) continue;
          filmed.set(viewportId, camera);
          cameras.set(viewportId, {
            worldTransform: { position: { x: camera.x, y: camera.y, z: 0 }, rotation: { x: 0, y: 0, z: camera.angle } },
            projection: { type: "orthographic", zoom: camera.zoom, near: -1, far: 1 },
            viewportId,
            active: true,
            priority: 0,
          });
        }
      },
      reference() {
        writeCameraViews(engine, views);
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio];
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("no 2d context");
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        for (const shape of Object.values<Shape>(SHAPES))
          for (const id of IDS) if ((shape.viewport ?? id) === id) draw(context, shape, id);
        return canvas.toDataURL();
      },
      worldAt: (x, y) => {
        const { x: worldX, y: worldY } = engine.run(() => screenToWorld(x, y, "main"));
        return [worldX, worldY];
      },
    };
  });
});
