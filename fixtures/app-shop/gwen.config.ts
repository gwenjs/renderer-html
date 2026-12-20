import rendererHtml from "@gwenjs/renderer-html/module";

export default {
  mainScene: "level",
  modules: [rendererHtml({ layers: { hud: { order: 100 }, menu: { order: 200 } } })],
};
