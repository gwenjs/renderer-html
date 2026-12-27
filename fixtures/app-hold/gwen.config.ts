import rendererHtml from "@gwenjs/renderer-html/module";

// `physicsHz` is a build option: the Playwright config builds this game once at 60 and once at 0.
export default {
  mainScene: "level",
  engine: { physicsHz: Number(process.env.PHYSICS_HZ ?? 60) },
  modules: [rendererHtml({ layers: { world: { order: 10, coordinate: "world" } } })],
};
