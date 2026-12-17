# Morphora

Morphora is a 3D anime character creator. The editor assembles characters from a body preset, a shared skeleton and modular assets. The playground tests the same runtime outside the editor.

## Run locally

Use Node.js 24 and pnpm 10 or 11 with the committed lockfile. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm dev:creator
```

Open the local URL printed by Vite. Run `pnpm dev:playground` to inspect the runtime separately. StyleGuard has its own [setup and dependencies](styleguard/README.md).

## Find the right files

| Area | Start here |
| --- | --- |
| Creator UI and preview setup | [apps/creator](apps/creator) |
| Runtime playground | [apps/playground](apps/playground) |
| Character assembly, rigging, loading, materials and export | [packages](packages) |
| Asset IDs, versions and runtime paths | [assets/registry.json](assets/registry.json) |
| Asset builders and packaging | [scripts](scripts) |
| Fitting, validation and signed publication | [styleguard](styleguard) |
| Candidate geometry and evidence | [Alex V2](review/alex-v2/README.md) and [Anya V2](review/anya-v2/VALIDATION_REPORT.md) |
| Unit and browser tests | [tests](tests) |

## Branches and checks

Use `develop` for integration and `main` for releases. Start a short-lived branch from the latest `origin/develop`. Open a pull request back to `develop` with the changes and test results. Promote a tested revision through a release PR to `main`.

Run `pnpm build`, `pnpm typecheck` and `pnpm test`. For viewport or export changes, install Chromium with `pnpm exec playwright install chromium` and run `pnpm test:e2e` after building both apps.

## Character assets

Check the body ID and revision before fitting a garment. Development previews may load candidates from [review](review). Preserve these paths while loaders or tests reference them. Keep the editable cage, exported GLB and fitting proxy distinct. See the [architecture](docs/ARCHITECTURE.md) and [fitting guide](styleguard/docs/FITTING.md).
