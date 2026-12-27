import rendererHtml from "@gwenjs/renderer-html/module";

// A world layer: the elements are placed by `follow` between two camera steps.
export default {
  mainScene: "level",
  modules: [rendererHtml({ layers: { world: { order: 10, coordinate: "world" } } })],
};
