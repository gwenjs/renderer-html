import { defineConfig } from "@gwenjs/app";
import renderer from "@gwenjs/renderer-html/module";
import sprite from "@gwenjs/sprite/module";

export default defineConfig({
  modules: [renderer(), sprite()],
  mainScene: "main",
  // One address, and no other port when it is taken: the preview stops, and the suite with it.
  vite: { preview: { host: "127.0.0.1", strictPort: true } },
});
