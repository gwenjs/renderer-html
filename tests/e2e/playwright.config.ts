import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const desktopChrome = devices["Desktop Chrome"];
if (desktopChrome === undefined) throw new Error("Desktop Chrome device is absent");

const root = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4181", trace: "retain-on-failure" },
  webServer: {
    command: "node scripts/e2e-fixture.mjs serve app-shop 4181",
    cwd: root,
    url: "http://127.0.0.1:4181/",
    timeout: 120_000,
    reuseExistingServer: false,
  },
  projects: [{ name: "chromium", use: { ...desktopChrome } }],
});
