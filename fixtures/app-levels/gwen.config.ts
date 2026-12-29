import rendererHtml from "@gwenjs/renderer-html/module";

export default {
  mainScene: "meadow",
  modules: [
    rendererHtml({ layers: { sky: { order: 0 }, world: { order: 10, coordinate: "world" } } }),
  ],
};
