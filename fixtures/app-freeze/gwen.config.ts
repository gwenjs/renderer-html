export default {
  mainScene: "level",
  modules: ["@gwenjs/renderer-html"],
  rendererHtml: { layers: { hud: { order: 100 }, menu: { order: 200 } } },
};
