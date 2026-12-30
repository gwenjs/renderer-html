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

`pnpm test:drawing` compares the boxes with the common reference of GWEN. It needs the latest stack of GWEN and `@gwenjs/cli`, so it runs as in the Chromium job of `.github/workflows/ci.yml`: one `registry.mjs run`, with `--publish https://github.com/gwenjs/cli`, and with `pnpm build`, `pnpm add -D @gwenjs/cli` and `pnpm run test:drawing` as its `--cmd`. The registry stops at the end of the run. Do that in a copy of the repository: it changes `package.json` and `pnpm-lock.yaml`, and those changes are not committed.
