# Integrate the standalone engine

Build the internal packages once on the Morphora checkout with Node 24 and pnpm 12. The package build uses the existing character-runtime dependency. Only the resulting archive crosses the project boundary.

```sh
pnpm install --frozen-lockfile
pnpm build:packages
mkdir -p test-results/engine
(cd packages/engine && pnpm pack --pack-destination ../../test-results/engine)
```

Copy morphora-engine-0.1.0.tgz to an external Three.js project. See the [package guide](../packages/engine/README.md) for the API, exact dependencies, ownership rules and loading errors. The [Vite example](../examples/threejs-engine-consumer/README.md) needs only the tarball and an explicitly supplied character. The package is unpublished.

## Verification

Install the dependencies under styleguard using its npm lockfile and install Chromium with pnpm exec playwright install chromium. Run these checks from the repository root.

```sh
pnpm check
pnpm aniguard
pnpm build
pnpm test:sdk
pnpm test:engine
```

The SDK suite captures the same preset as a new male Studio session. It checks the v2 identifier, 2.0.0 revision and composed portrait before writing review data to test-results/runtime/male. Separate roundtrips exercise sculpted Alex v2 and Anya v2. Production approval checks remain in the exporter. A review export must never be offered as approved content.

The engine suite creates a temporary npm project outside the workspace, packs the engine, validates its file list, checks npm's installed dependency graph, typechecks the consumer and runs Vite. Playwright serves only the built files from a synthetic HTTPS origin. It first measures empty startup, then adds the single verified GLB. The game never connects to Studio. A second scene loads Anya v2 independently after the Alex-only runs. A game build can use a local File or pinned remote URL. Keep the approval catalog and digest in host-controlled data.

Review test-results/engine/metrics.json and the paired PNGs in test-results/runtime/{male,female} and test-results/engine. The Studio side uses the assembled character and the production illustrate function before export. The consumer receives StudioEffects automatically on load. Both use a 1024-square buffer, identical perspective camera, lighting, pose and animation sampling. Check the seven static views on both characters and the walk and reset captures on Alex. Camera, lighting and canvas ownership remain with the host.

Standard glTF viewers cannot reconstruct Studio's shader. In a Three.js WebGL game, use MorphoraEngine to display the character. Check handle.capabilities.rendering for StudioEffects. Keep the ink group outside any model-only export. The package has no dependency on Studio's React components.

## Extension boundary

A host can use object3D, getBone and getSocket for external attachment systems. Do not mutate shared resources. Remove external attachments and release their resources in the game. Keep additional solvers behind explicit activation. A future connection layer can register versioned sources and hashes without changing the mixer or rendering loop. Publishing, authentication, approval policy and synchronization are separate work.
