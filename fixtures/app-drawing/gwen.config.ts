import { defineConfig } from "@gwenjs/app";
import renderer from "@gwenjs/renderer-html/module";

export default defineConfig({
  modules: [renderer()],
  mainScene: "main",
  // One address, and no other port when it is taken: the suite never reads the page of another program.
  vite: { preview: { host: "127.0.0.1", strictPort: true } },
});
