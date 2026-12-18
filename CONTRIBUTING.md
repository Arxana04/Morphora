# Contributing to Morphora

Thanks for helping build Morphora! This guide gets you from clone to pull request.

## Setup

Requirements: **Node.js 24** and **pnpm 12**.

```bash
pnpm install
pnpm dev:creator        # studio + landing page on http://localhost:5173
pnpm dev:playground     # runtime playground on http://localhost:5174
```

## Project layout

| Path | What lives there |
| --- | --- |
| `apps/creator` | Landing page (`src/site`) and the studio (`src/components`, `src/store`, `src/agent`) |
| `apps/playground` | Runtime test bed that spawns exported characters |
| `packages/*` | Typed libraries: schema, registry, loader, assembler, exporter, runtime |
| `packages/morphora-mcp` | MCP server + local bridge for AI assistants (plain ESM, no dependencies) |
| `assets/`, `presets/` | Rigged GLB library and its registry |
| `styleguard/` | Asset submission validator (separate npm project) |
| `tests/unit`, `tests/e2e` | Vitest and Playwright suites |

## Branches and pull requests

Branch from `main` (`feat/`, `fix/`, `asset/`, `docs/` or `chore/`) and open your pull request **into `main`**, the branch the website deploys from. There are no integration branches. The **Target main** workflow retargets a pull request opened against any other branch to `main`, and opens a pull request into `main` for any pushed branch that has none. Nothing merges automatically: review and CI decide.

## Before you open a pull request

```bash
pnpm check          # build package types, typecheck everything, run unit tests
pnpm build          # production builds of both apps
pnpm test:e2e       # Playwright against the built apps (run `pnpm exec playwright install chromium` once)
```

All three run in CI and must pass.

- Keep changes focused; one topic per pull request.
- Add or update tests with every behaviour change. Bug fixes start with a failing test.
- Match the existing style: TypeScript strict mode, functional React components, Tailwind utility classes, and the palette in `apps/creator/src/index.css`.
- New UI must work with the keyboard, respect `prefers-reduced-motion`, and keep text contrast at WCAG AA.
- Never commit secrets, `.env` files or `.morphora/` session files.

## Commit messages

Use short imperative subjects (`Add hip socket placement`, `Fix GLB truncation check`).
Reference issues with `Fixes #123` in the body when relevant.

## Assets

New body, clothing or accessory GLBs go through StyleGuard. See
[`styleguard/README.md`](styleguard/README.md) and
[`docs/ASSET_COMPATIBILITY.md`](docs/ASSET_COMPATIBILITY.md). Assets must be
released under a licence compatible with MIT and declare it in `assets/registry.json`.

## Code of conduct

By taking part you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
