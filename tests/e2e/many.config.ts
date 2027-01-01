/** Not to merge: the walls at a density of 3, `TURNS` times, each time in a fresh browser. A project has its own. */
import { defineConfig } from "@playwright/test";
import config from "./playwright.config.js";

const webkit = config.projects?.find(({ name }) => name === "webkit");
export default defineConfig({
  ...config,
  workers: 3,
  projects: Array.from({ length: Number(process.env.TURNS ?? 6) }, (_, turn) => ({
    ...webkit,
    name: `webkit ${turn}`,
    testMatch: "**/repeat.webkit.pw.ts",
    grep: /density of 3/,
    use: { ...webkit?.use, launchOptions: { env: { ...process.env, TURN: `${turn}` } } },
  })),
});
