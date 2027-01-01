import rendererHtml from "@gwenjs/renderer-html/module";

export default {
  mainScene: "world",
  modules: [rendererHtml({ layers: { sky: { order: 0 }, hud: { order: 1 } } })],
};
