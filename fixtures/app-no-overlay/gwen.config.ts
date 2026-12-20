import rendererHtml from "@gwenjs/renderer-html/module";

// No overlay scene; the module default freezeCoveredUi turns the module flag htmlFreezeCovered on.
export default {
  mainScene: "level",
  modules: [rendererHtml({ layers: { hud: { order: 100 } }, freezeCoveredUi: true })],
};
