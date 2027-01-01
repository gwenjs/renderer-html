# Contributing

## Setup

This repository uses pnpm.

```sh
pnpm install
```

## Quality gate

These commands must pass before a change is ready:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test
```

The browser tests read the built files:

```sh
pnpm build
pnpm exec playwright install chromium webkit
pnpm test:e2e
```

`pnpm test:drawing` compares the boxes with the common reference of GWEN, in Chromium and in WebKit, `pnpm test:hud` checks the texts of `useHudText`, `pnpm test:clock` checks that a sprite of `@gwenjs/sprite` follows `engine.timeScale`, and `pnpm test:backdrop` checks the maps of `useTiles`, in Chromium, Firefox and WebKit. They need the latest stack of GWEN, `@gwenjs/cli` and `@gwenjs/sprite`, so they run as in the Chromium job of `.github/workflows/ci.yml`: one `registry.mjs run`, with `--publish https://github.com/gwenjs/cli` and `--publish https://github.com/gwenjs/sprite`, and with `pnpm build`, `pnpm add -D @gwenjs/cli @gwenjs/sprite`, `pnpm run test:drawing`, `pnpm run test:hud`, `pnpm run test:clock` and `pnpm run test:backdrop` as its `--cmd`. The registry stops at the end of the run. Do that in a copy of the repository: it changes `package.json` and `pnpm-lock.yaml`, and those changes are not committed.
