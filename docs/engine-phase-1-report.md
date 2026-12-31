# Morphora Engine Phase 1 verification

## A. Repository audit

See [architecture and package boundaries](engine-architecture.md). The existing portable importer enforces embedded content, size and extension limits, SHA-256, schema and rig compatibility, and Khronos validation. The full assembly entry point can reach Studio's default registry. The engine uses only portable loading, selected runtime controllers and their shared contracts.

## B. Implementation

- Shared the StudioEffects shader in material-system. Engine handles and both Playground character slots render it automatically. The original Creator shader path links to the shared implementation. StyleGuard's protected shader and hair source inventories still match.
- Added packages/engine with an ESM facade, declaration build, isolation checks and usage guide. Three and its addons remain external.
- Extended character-runtime importer and portable reconstruction with abort signals, template leases, material copies, clip checks and independent skeleton clones. Existing Morphora.load, spawnCharacter and CharacterRuntime calls remain available.
- Added capability detection in character-assembler blink and hair. The assembled portrait records its eyelid style in mesh extras. Older exports missing that flag cannot reliably infer composed eyelid placement.
- Shared Creator's newStudioConfig between the store and SDK test. The SDK previously migrated generic defaults, retained the original portrait, changed proportions and applied a sculpt. The standalone review now requires Studio's composed portrait on body_male_alex_v2 version 2.0.0. The separate sculpted test still runs. Playground's default protagonist now selects the composed eyes. Existing saves were left alone.
- Added examples/threejs-engine-consumer, scripts/check-engine.mjs, root test:engine and runtime SDK unit cases. Updated the lockfile, SDK review captures and validation report. No assets, authoring tools or animation libraries were added to the distribution.

## C. Distribution

The [installation guide](engine-integration.md) explains how to reproduce the test. In an isolated temporary directory the test ran npm install --ignore-scripts --no-audit --no-fund ./morphora-engine-0.1.0.tgz and imported MorphoraEngine from @morphora/engine. npm ls resolved one three@0.187.0 shared with the game. The other direct runtime dependencies were Zod, gltf-validator and fast-png. See [machine results](engine-metrics.json) for the complete production tree, archive inventory and bootstrap requests.

| Measurement | Result |
|---|---:|
| Archive | 31,017 bytes |
| Installed production node_modules including Three, du -sk | 31,184 KiB |
| All emitted consumer JS including lazy chunks and test views | 1,110,264 bytes |
| Sum of gzip sizes | 308,092 bytes |
| Character meshes, textures, wardrobes, authored clips | 0 each |
| Empty character or registry requests | 0 |

The tarball contains the ESM entry, optional PNG decoder adapter, declarations, license, README and package metadata. The browser received HTML and JS only at startup. Optional face and hair code ships with this facade. Controllers are created on demand. No claim of complete feature-level tree shaking.

## D. Runtime and visual verification

Tested with Chromium 160.0.8195.19 on Apple M3, macOS arm64, SwiftShader enabled, 1024 × 1024. Playwright allowed only built game files from the synthetic game origin. The SDK's Studio server had exited. Other repository processes ran concurrently but were inaccessible from the game. A single initialization measured 0.1 ms. The mean across 10,000 empty constructions was 0.00022 ms, below single-call timer resolution.

| Instances | Load batch ms | Mean update ms |
|---:|---:|---:|
| 1 | 145.0 | 0.0250 |
| 5 | 84.7 | 0.0575 |
| 10 | 87.7 | 0.1125 |
| 25 | 106.6 | 0.2817 |

Each batch started with a cold template cache. Later batches reused warmed JS modules and browser state. CPU timings cover 120 updates at 1/60 s with alternating Walk_Forward and Idle, without rendering. These are local observations. GPU timing and retained heap were not measured. Source bytes describe the 3,048,084-byte GLB, not GPU usage.

The exported Alex v2 has 7,509 body vertices, 2,892 hair vertices, a crew tee and shorts. The body digest matches the current creator-dev/male_base_v2.glb in both checkouts. The SDK checked bind matrices, hierarchy, textures, geometry, morphs and seven fractions per clip. The maximum sampled vertex difference was 0.000135 mm or less. The exported clips are Idle, Walk_Forward, Run_Forward, Sprint_Forward and Jump.

The consumer exercised pause, resume, speed, crossfade, one-shot completion, rest reset, independent positions, poses, eyelid material hooks and wind-driven hair. Each batch made one request and held one template. Disposing a sibling left the other geometry live. Fifty more spawn/remove cycles held one reference to the surviving actor. Instances, mixers, cache entries, pending loads, references and encoded bytes all returned to zero after disposal. Counters alone cannot prove the absence of every heap leak.

All 17 full-resolution StudioEffects comparisons passed. Alex v2 and Anya v2 were compared from the front, back, both sides, both three-quarter views and a facial close-up. Alex also ran two walk poses and a rest reset. The largest mean absolute RGBA channel errors were 0.000142 for Alex and 0.000079 for Anya on a 0–255 scale. Pixel differences are consistent with floating-point conversion and rasterization. The lighting, camera and resolution were identical. A generic three-joint fixture independently verified shader installation, skeleton sharing with its outline and disposal.

The primary benchmark used only the current Alex export. Anya was explicitly supplied to a fresh scene after the production smoke test. The SDK and consumer records contain matching GLB digests for both characters.

## E. Checks

The initial SDK run failed at Idle time zero with 1.164 mm displacement. Offline sampling omitted pose correctives normally applied by the renderer. Both reference and imported samples now invoke the existing corrective function. Tolerances remain unchanged. The SDK passed for both v2 exports with zero Khronos errors or warnings. StyleGuard export integrity, rig and animation passed. Visual approval remains review_required.

The initial working tree passed 218 unit tests. The separate origin/main checkout has a different test inventory. The final pnpm check passed typechecking and all 214 unit tests, including engine recovery and invalid bindings. A concurrent run exceeded the mesh sculpt timing limit. The clean rerun passed without changing that test. Package and app builds, preset checks, all 19 AniGuard checks, the five StyleGuard portable and preset-review tests, pnpm test:sdk and pnpm test:engine passed.

Before the StudioEffects integration, the full browser run passed 37 directly, one cloth case on retry, and timed out on three Ninja startup checks. The dependent agent test did not start. Two attempted focused reruns expanded to the full suite through project dependencies and were stopped. A one-worker rerun of the cloth, Ninja and agent files passed all seven, covering all prior failures and the blocked test. This is combined coverage across runs. The initial browser run overlapped rebuilds. The final standalone archive entry matches the rebuilt JS byte for byte.

After integrating StudioEffects, build, typecheck, all 214 unit tests, all 19 AniGuard checks, five StyleGuard tests, SDK roundtrips and the isolated production engine check passed. StyleGuard review_required is a publication status. No approval was granted.

Final broad Studio browser coverage is **unverified**. The original portrait test was excluded to keep the current portrait. An initial Playwright project dependency selected it despite the filter. That attempt timed out before the portrait switch and was stopped. After restarting without dependencies, six cases passed. The Alex home-slippers case timed out waiting for the initial 62-bone character before fitting. System load exceeded 350 and the run was stopped with 34 cases outstanding. This result does not establish whether a Studio regression exists. Rerun on an idle machine with the following command.

```sh
CI=true pnpm test:e2e --no-deps --workers=1 --grep-invert 'Alex can switch eye portraits'
```

Archive SHA-256 is edba7569958dcd0c7789014f01fc2c0c11ab757f239f092b67a8f7d4793c33ff. The reviewed GLB hash in engine-metrics.json matches the SDK validation record. The isolated npm project was built without a Studio server dependency. No user-owned development server was stopped.

## F. Limitations

No general expression solver, animated scale, game root translation, live garment fitting, unsupported material extensions or unapproved production export. Remote sources require trusted HTTPS pins. Blink needs named morphs or supported portrait atlas data. Hair simulation needs a profile and movable surfaces. Studio-specific custom hair, expressions and animation authorship cannot be recovered from arbitrary GLBs. The release workflow and full signed asset publication pipeline were not invoked.

## G. Bridge readiness

The local adapter supports an empty registry, explicit versioned loading, pinned URLs and independent handles. It can support future protocol design. Production asset approval and distribution remain separate. No Bridge, Anime World changes, npm publication, push or PR.
