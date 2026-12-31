import rendererHtml from "@gwenjs/renderer-html/module";

const world = { order: 10, coordinate: "world" as const };

export default {
  mainScene: "views",
  modules: [
    rendererHtml({
      layers: {
        "world-main": { ...world, viewportId: "main" },
        "world-right": { ...world, viewportId: "right" },
        "screen-main": { order: 20, viewportId: "main" },
        "screen-right": { order: 20, viewportId: "right" },
      },
    }),
  ],
};
