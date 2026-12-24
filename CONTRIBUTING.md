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

## Pull request titles and labels

Use conventional pull request titles so history stays readable (for example `feat(studio): add eye highlight control`, `fix(runtime): validate GLB chunk alignment`, `docs: clarify WOCS workflow`). Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`, `asset`. Start the summary after the colon with a lowercase letter.

GitHub Actions automatically applies `area:` labels from the files changed, a `size:` label (ignoring lockfiles and binary assets), and welcomes first-time contributors. The WOCS label check warns in the workflow summary if a PR has missing or conflicting scoring labels.

## Automated checks

| Check | What it verifies |
| --- | --- |
| **CI** | Typecheck, unit tests, production builds, GitHub Pages sub-path build, Playwright E2E, AniGuard, presets and StyleGuard tests |
| **CodeQL** | Security and quality analysis across TypeScript and JavaScript |
| **Dependency review** | Blocks high-severity vulnerable dependencies and incompatible licences |
| **StyleGuard** | Asset submission checks and signed runtime library integrity |
| **Community** | Conventional PR titles, size labels and first-time contributor welcome |
| **Pull request triage** | Area labels and `wocs` + single `level 1` / `level 2` / `level 3` label consistency |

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

## Winter of Code Social 2026

Morphora is participating in [Winter of Code Social 2026](https://woc.codesocial.tech). Beginners are welcome.

### Find and claim an issue

1. Register for WOCS and browse the [open WOCS issues](https://github.com/Arxana04/Morphora/issues?q=is%3Aissue+is%3Aopen+label%3Awocs). First-time contributors can start with [level 1 issues](https://github.com/Arxana04/Morphora/issues?q=is%3Aissue+is%3Aopen+label%3Awocs+label%3A%22level+1%22).
2. Comment on the issue with a short approach and wait for a mentor or maintainer to assign it. Work on one assigned issue at a time. Discuss new scope in an issue before coding.
3. Fork Morphora, create a focused branch from `main`, run the checks above, and open a PR against `main`. Link the assigned issue, explain the change and report actual test results. Attach before/after screenshots or six-view evidence for visible character changes.
4. Keep issue and review discussions public on GitHub or in Morphora’s Code Social Discord forum. If you cannot continue, let a mentor know so the task can be reassigned.

### WOCS scoring

Only merged PRs by registered WOCS contributors count. A maintainer or mentor must apply `wocs` and exactly one of the following case-sensitive labels **before merging**:

| Label | Points | Scope |
| --- | ---: | --- |
| `level 1` | 2 | Focused documentation, accessibility, simple fixes or tests |
| `level 2` | 5 | Moderate feature or bug fix within one subsystem |
| `level 3` | 11 | Substantial, complex work with meaningful verification |

The maintainer or mentor decides the final level; it cannot change after merge. Do not split work to collect points or submit cosmetic changes solely for scoring. See the [leaderboard](https://woc.codesocial.tech/leaderboard).

### AI-assisted contributions

AI assistance is allowed when it supports understanding, not as a substitute for it. Disclose substantial AI assistance in the PR, explain the implementation and tradeoffs in your own words, review every change, and run the relevant tests yourself. Do not submit unreviewed generated code, assets, issues, comments or review replies. Never upload secrets, private references or unlicensed assets to an AI service. Contributors remain responsible for accuracy, licensing and security.

### Morphora quality gates

- Use Alex V2 as the canonical male character foundation for new character, facial anatomy and mesh work; never fall back to Alex V1. Preserve versioned data, editable geometry and repeatable evidence.
- Do not weaken StyleGuard, AnatomyGuard, AniGuard or existing tests to make a change pass. Validate original assets, licence provenance, rig and garment fit.
- Distinguish in-Studio features from verified exported behaviour. Do not claim game-engine compatibility without testing the actual deliverable in the target engine.
