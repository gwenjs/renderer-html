/** Not to merge: a page that stops by itself, then a browser. Does the CI keep why? */
import { execSync } from "node:child_process";
import { test } from "@playwright/test";

const kill = (name: string) => {
  const all = execSync("ps -Ao pid=,command=").toString().split("\n");
  const pid = all.filter((line) => line.includes("ms-playwright/webkit") && line.includes(name)).map((line) => Number(line.trim().split(" ")[0])).at(-1);
  if (pid === undefined) throw new Error(`no process ${name}`);
  console.log(`stops ${name} ${pid}`);
  process.kill(pid, "SIGSEGV");
};
for (const name of ["com.apple.WebKit.WebContent", "/MacOS/Playwright"])
  test(`stops ${name}`, async ({ page }) => {
    await page.goto("/");
    setTimeout(() => kill(name), 500);
    await page.evaluate(() => new Promise((done) => setTimeout(done, 5000)));
  });
