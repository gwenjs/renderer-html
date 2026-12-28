import rendererHtml from "@gwenjs/renderer-html/module";

// No layer: the boxes of `./visual` have the one of the renderer.
export default {
  mainScene: "level",
  modules: [rendererHtml()],
};
