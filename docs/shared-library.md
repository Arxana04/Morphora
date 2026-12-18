# Shared library

In the development Creator, choose **Anime Models**, open the recipient in Studio and select **Shared library**. Use the source filter to mix components. Save to keep the recipient’s local history. JSON stores editable references and overrides. GLB carries the visible model and a static portrait. Interactive blink, editor controls, brush history and shader logic require Creator. The signed production inventory remains unchanged.

## Adding a component

1. Mark the part in the source builder before batching. Keep skin and gameplay effects out of the group. Use an existing joint or an item group with a name matching the part key. Map its region in the native adapter. Keep the mesh local to the recipient rig.
2. Register the key in the conversion definitions in `scripts/shared-library.mjs`. Keep IDs stable and increment the version for an incompatible revision. Record artwork permission independently of source licensing. Name a default accessory in `nativeProfiles.ts` only if it belongs in the starting outfit.
3. Run the converter and inspect the registry diff. Existing target lists survive regeneration. A declared target describes an experimental fit. Do not promote it without surface, motion, export and rights review.
4. Start the development Creator on port 5173. Run the commands below from the workspace root. Capture the baseline before changing the source. The review directory is separate from the catalog.

```sh
mkdir -p /tmp/library-report
node scripts/library-review.mjs /tmp/library-baseline
node scripts/shared-library.mjs --write
node scripts/shared-library.mjs
pnpm build
pnpm typecheck
LIBRARY_REPORT=/tmp/library-report pnpm test --maxWorkers=1
pnpm test:e2e tests/e2e/shared-library.spec.ts tests/e2e/phase1.spec.ts tests/e2e/anime-gallery.spec.ts --workers=2 --output=/tmp/lib-play-final
pnpm test:e2e tests/e2e/shared-library.spec.ts --output=/tmp/libraryHistory
(cd styleguard && ./node_modules/.bin/vitest run tests/shared-library.test.ts tests/anime-v2.test.ts tests/blink.test.ts)
D=/Users/mahipatni/.codex/visualizations/2026/12/17/01a28413-ba1d-7cc0-81af-d05d8900a3db/shared-library
node scripts/library-review.mjs "$D/mixed" mixed
node scripts/library-review.mjs "$D/after"
node scripts/library-coverage.mjs /tmp/library-report "$D"
```

## Migration and review

Opening a legacy cast save in development creates a new project ID. The copy adds split parts from the original garment defaults. Existing Anime Models v2 edit lists remain available and new source edits use v3 storage with mesh IDs and topology versions. Indexed brush edits remain specific to their legacy preview mesh. Do not transfer strokes to a different topology by vertex number.

The inventory counts identified components, including alternate Naruto outerwear and scroll. It cannot establish that every source variant has been found. The matrix checks editing, JSON reconstruction, a single visible skin, finite positions, weight sums, transforms and morph values. The turn sheets sample 30-degree increments under two lights. Renderer memory values count GPU resources reported by Three.js. Timing is a single assembly or repeat load in one browser session.

Remaining review includes garment intersections and openings, pose and gaze extremes, hair dynamics, shader fidelity, socket adjustments, separate hardware channels and individual item thumbnails. Alex and Anya have no separate v2 footwear or accessory entries in this conversion. Keep the project JSON for further edits.
