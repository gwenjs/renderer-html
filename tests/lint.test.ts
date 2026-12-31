/**
 * `pnpm lint` applies the rules of the other GWEN repositories to each file of `src`, `tests`,
 * `fixtures` and `scripts` (#104).
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readJson, readText, root, section } from "./support/repo.js";

const FOLDERS = ["src", "tests", "fixtures", "scripts"];
/** What a test writes: removed after it. */
const made: string[] = [];
afterEach(async () => {
  for (const each of made.splice(0)) await rm(each, { recursive: true, force: true });
});

/** What the lint prints in `folder`. A lint that stops before the end, on its config for example, fails. */
async function lint(folder: string, format: string): Promise<string> {
  const args = ["--config", "oxlint.json", "--format", format, ...FOLDERS];
  const options = { cwd: folder, maxBuffer: 1 << 26 };
  const { failed, printed } = await new Promise<{ failed: boolean; printed: string }>((done) => {
    execFile(path.join(root, "node_modules/.bin/oxlint"), args, options, (error, out) =>
      done({ failed: error !== null, printed: out }),
    );
  });
  if (failed) expect(printed).toMatch(/\d+ problems?\s*$|"number_of_files"/);
  return printed;
}

/** Each error of the lint in `folder`: `<file> <rule>`. */
async function errors(folder: string): Promise<string[]> {
  const printed = await lint(folder, "unix");
  // The last line says how many there are: a line that is not read makes the count wrong.
  const [, count] = /(\d+) problems?\s*$/.exec(printed) ?? [];
  const found = [...printed.matchAll(/^(.+?):\d+:\d+: .*\[(\w+)\/(.+)\]$/gm)];
  expect(found.length).toBe(Number(count ?? 0));
  return found.flatMap(([, file, level, rule]) => (level === "Error" ? [`${file} ${rule}`] : []));
}

/** What `git ls-files` names in the four folders. */
const git = (...args: string[]): Promise<string[]> =>
  new Promise((done, fail) => {
    execFile("git", ["ls-files", ...args, "--", ...FOLDERS], { cwd: root }, (error, out) =>
      error ? fail(error) : done(out.split("\n").filter(Boolean)),
    );
  });

/** The files on the disk: git still names one that is removed and not staged. */
async function onDisk(...args: string[]): Promise<string[]> {
  const removed = await git("-d");
  return (await git(...args)).filter((name) => !removed.includes(name));
}

describe("pnpm lint", () => {
  it("passes the config of the repository, on the four folders", () => {
    expect(section(readJson("package.json"), "scripts").lint).toBe(
      "oxlint --config oxlint.json src tests fixtures scripts",
    );
  });

  // An update of oxlint changes package.json alone: write the new version in ci.yml too.
  it("is what the CI runs, with the same version of oxlint", () => {
    const manifest = readJson("package.json");
    const { lint: script } = section(manifest, "scripts");
    const { oxlint } = section(manifest, "devDependencies");

    expect(readText(".github/workflows/ci.yml").split("\n")).toContain(
      `      - run: npx --yes ${String(script).replace("oxlint", `oxlint@${oxlint}`)}`,
    );
  });

  it("has each rule of renderer-canvas, at the same level, and leaves no file out of one", () => {
    expect(readJson("oxlint.json")).toEqual({
      $schema:
        "https://raw.githubusercontent.com/oxc-project/oxc/main/npm/oxlint/configuration_schema.json",
      rules: {
        "no-unused-vars": "error",
        "no-var": "error",
        "prefer-const": "error",
        eqeqeq: "error",
        "no-console": "warn",
        "typescript/no-explicit-any": "error",
        "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
        "typescript/no-non-null-assertion": "error",
        "typescript/ban-ts-comment": [
          "error",
          { "ts-ignore": true, "ts-expect-error": "allow-with-description" },
        ],
      },
      env: { browser: true, node: true },
      ignorePatterns: ["dist/**", "node_modules/**"],
    });
  });

  // An ignore file, or a folder with a name such as `dist`, takes files out of the lint in silence.
  it("reads each file of code of the four folders", async () => {
    const [, count] = /"number_of_files": (\d+)/.exec(await lint(root, "json")) ?? [];
    // A new file counts before it is in git. What git ignores is written by a build.
    const names = await onDisk("-c", "-o", "--exclude-standard");
    const all = names.filter((name) => /\.[cm]?[jt]sx?$/.test(name));

    expect(all.length).toBeGreaterThan(140);
    expect(Number(count)).toBe(all.length);
  });

  it("finds no error in the repository", async () => {
    expect(await errors(root)).toEqual([]);
  });

  it.each([
    { code: "typescript(no-explicit-any)", line: "export const a = (b: any) => b;" },
    { code: "typescript(consistent-type-assertions)", line: "export const a = {} as object;" },
    { code: "typescript(no-non-null-assertion)", line: "export const a = (b?: Date) => b!;" },
    { code: "eslint(no-unused-vars)", line: "const a = 1;" },
  ])("refuses a new $code in each folder", async ({ code, line }) => {
    const copy = await realpath(await mkdtemp(path.join(os.tmpdir(), "gwen-lint-")));
    made.push(copy);
    await writeFile(path.join(copy, "oxlint.json"), readText("oxlint.json"));
    for (const each of FOLDERS) {
      await mkdir(path.join(copy, each));
      await writeFile(path.join(copy, each, "new.ts"), `${line}\nexport const c = [1] as const;\n`);
    }

    expect((await errors(copy)).sort()).toEqual(
      FOLDERS.map((each) => `${each}/new.ts ${code}`).sort(),
    );
  });

  it("no comment turns a rule off", async () => {
    const off = new RegExp(["oxlint", "eslint"].map((tool) => `${tool}-disable`).join("|"));
    const names = await onDisk();

    expect(names.length).toBeGreaterThan(140);
    expect(names.filter((name) => off.test(readText(name)))).toEqual([]);
  });
});
