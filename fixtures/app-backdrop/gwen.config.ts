import { join } from "node:path";
import rendererHtml from "@gwenjs/renderer-html/module";

export default {
  mainScene: "world",
  modules: [rendererHtml({ layers: { sky: { order: 0 }, hud: { order: 1 } } })],
  // The package does not give this file to the games yet.
  vite: { resolve: { alias: { "@gwenjs/renderer-html/backdrop": join(import.meta.dirname, "node_modules/@gwenjs/renderer-html/dist/backdrop.js") } } },
};
