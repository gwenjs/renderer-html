import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4391";

export default defineConfig({
  testMatch: "*.pw.ts",
  use: { baseURL: url },
  webServer: {
    command: "../../node_modules/.bin/gwen build && ../../node_modules/.bin/gwen preview --port 4391",
    url,
    reuseExistingServer: false,
  },
});
