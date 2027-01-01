import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "*.pw.ts",
  use: { baseURL: "http://127.0.0.1:4391" },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "../../node_modules/.bin/gwen build && ../../node_modules/.bin/gwen preview --port 4391",
    // Not `url`: any program that answers there during the build would count as this one.
    wait: { stdout: /Preview ready at/ },
  },
});
