# StyleGuard

A local developer tool for inspecting community GLB and VRM submissions. The TypeScript rule engine runs without React. The browser inspector and CLI share rules, pinned reference data and a six-camera renderer. No publication service is included.

## Run from the repository root

Use Node 24 and npm. The independent project uses its own lockfile.

```sh
cd styleguard
npm ci
npx playwright install chromium
npm run build
npm test
npm run test:browser
npm run dev
```

Open [the inspector](http://127.0.0.1:5180). It validates a real sample on startup. Drop a model and its JSON together. Switch between the submitted materials and neutral geometry, rotate the model, inspect weights through the rig checks and download the report. Hover a thumbnail for its PNG. Production and Geometry have separate galleries.

## Anatomy and clipping

Choose **Reference fit** to see measurements for each declared preset. Turn on **Fit inspection** for landmarks and contact markers. The demo tests five male presets. Upload the GLB and JSON in [fixtures/fit](fixtures/fit) for a deliberately intersecting test. See [Anatomy and clipping](docs/ANATOMY.md) for coverage, thresholds and missing reference surfaces.

## Motion tests

Select **Run motion tests** to sample ten movements on every declared preset. Pick a clip in **Motion results** and click an amber frame to inspect its measurements and markers. See [Motion and spring testing](docs/MOTION.md) for clip sources, thresholds and limitations.

## CLI

```sh
./bin.mjs validate fixtures/valid/crew.glb --motion --report reports
./bin.mjs validate fixtures/valid/crew.glb --category upper-clothing --standard standards/clothing.standard.json --json
./bin.mjs validate fixtures/valid --recursive --report reports --render
./bin.mjs render fixtures/valid/crew.glb --reference male_lean --views six
./bin.mjs validate fixtures/invalid/weights.glb --report reports
```

Run `npm link` in this directory if you want the command name `styleguard` on your PATH. A single file reads a same-stem JSON sidecar unless you pass `--metadata path`. The file must declare the selected category. With no category or usable metadata, CLI diagnostics default to body and the metadata check fails. Batch results are sorted. Rendering uses the first claimed preset by default. Choose another claimed preset with `--reference`. Use `--report dir` for JSON and plain text. Rendering also writes PNGs and defaults to the reports directory. Plain validation explicitly skips renders.

|Exit|Meaning|
|---|---|
|0|Technical pass. Review may still be pending.|
|1|Blocking checks, including failed requested previews.|
|2|CLI usage, I/O, processing timeout or runtime error.|
|3|Technical pass awaiting review when using `--review-exit`.|

[Asset specification](docs/ASSET_SPECIFICATION.md) · [Rule catalog](docs/VALIDATION_RULES.md) · [Integration and architecture](docs/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md) · [Art direction](standards/ART_DIRECTION.md) · [Security](SECURITY.md) · [Status](PROGRESS.md)

The demonstration garment derives from Morphora's crew tee. The body sources recorded in Morphora's registry are [Arxana04/character-library](https://github.com/Arxana04/character-library), Alex and Anya, listed there as MIT. Check attribution and redistribution rights before distributing binaries. The project's own release license requires owner selection.
