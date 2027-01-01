import rendererHtml from "@gwenjs/renderer-html/module";

const main = { coordinate: "world" as const, viewportId: "main" };

export default {
  mainScene: "level",
  modules: [
    rendererHtml({
      layers: {
        world: { order: 10, ...main },
        far: { order: 11, ...main, parallax: { x: 0.5, y: 0.25 } },
        right: { order: 12, ...main, viewportId: "right" },
        screen: { order: 20 },
      },
    }),
  ],
};
