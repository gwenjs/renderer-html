import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const { "Desktop Chrome": desktopChrome, "Desktop Safari": desktopSafari } = devices;
if (!desktopChrome || !desktopSafari) throw new Error("a desktop device is absent");

const root = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 3,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4181", trace: "retain-on-failure" },
  // app-shop (a modal pause) on 4181, the base URL; app-town (a keepAlive scene) on 4182;
  // app-freeze (a freezing modal) on 4183; app-follow (spawned actors with a followed element) on 4184;
  // app-hold (an actor spawned in a modal) on 4185 at `physicsHz` 60 and on 4186 at 0;
  // app-visual (the boxes of ./visual, no layer in the config) on 4187; app-images (its pictures) on 4188;
  // app-levels (two levels and a door) on 4189; app-views (two viewports, with a camera or not) on 4190;
  // app-stretched (a game in an element of another size) on 4191; app-turn (a camera that turns) on 4192;
  // app-backdrop (maps and scenery) on 4193.
  webServer: [
    ["app-shop", 4181],
    ["app-town", 4182],
    ["app-freeze", 4183],
    ["app-follow", 4184],
    ["app-hold", 4185],
    ["app-hold", 4186, "0"],
    ["app-visual", 4187],
    ["app-images", 4188],
    ["app-levels", 4189],
    ["app-views", 4190],
    ["app-stretched", 4191],
    ["app-turn", 4192],
    ["app-backdrop", 4193],
  ].map(([fixture, port, physicsHz = "60"]) => ({
    command: `node scripts/e2e-fixture.mjs serve ${fixture} ${port}`,
    cwd: root,
    env: { PHYSICS_HZ: `${physicsHz}` },
    wait: { stdout: new RegExp(`serving ${fixture} on ${port}`) },
    timeout: 120_000,
  })),
  // Safari draws a filter another way than Chromium: `*.webkit.pw.ts` reads the pixels of WebKit.
  projects: [
    { name: "chromium", testIgnore: "**/*.webkit.pw.ts", workers: 1, use: { ...desktopChrome } },
    {
      name: "webkit",
      testMatch: "**/*.webkit.pw.ts",
      fullyParallel: true,
      // A trace films the page for each test. In WebKit, the film of a page that tests share never ends: with one more
      // for each test, a test of 0.3 s takes 16 s after 75 of them. The trace keeps all but the film.
      use: { ...desktopSafari, trace: { mode: "retain-on-failure", screenshots: false } },
    },
  ],
});
