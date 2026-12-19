// No overlay scene; the module default freezeCoveredUi turns the module flag htmlFreezeCovered on.
export default {
  mainScene: "level",
  modules: ["@gwenjs/renderer-html"],
  rendererHtml: { layers: { hud: { order: 100 } }, freezeCoveredUi: true },
};
