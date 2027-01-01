import { join } from "node:path";
import rendererHtml from "@gwenjs/renderer-html/module";

export default {
  mainScene: "meadow",
  modules: [
    rendererHtml({ layers: { sky: { order: 0 }, world: { order: 10, coordinate: "world" } } }),
  ],
  vite: { resolve: { alias: { "@gwenjs/renderer-html/backdrop": join(import.meta.dirname, "node_modules/@gwenjs/renderer-html/dist/backdrop.js") } } },
};
