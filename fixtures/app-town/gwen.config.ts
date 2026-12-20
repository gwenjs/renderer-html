import rendererHtml from "@gwenjs/renderer-html/module";

export default {
  mainScene: "town",
  modules: [rendererHtml({ layers: { hud: { order: 100 } } })],
};
