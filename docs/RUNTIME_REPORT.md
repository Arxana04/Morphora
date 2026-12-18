# Runtime implementation and verification • 17 December 2026

**Scope** — Phase 0 contracts and Phase 1 portable reconstruction. The dedicated branch is `feat/runtime-sdk-phase1`, based on `feat/anatomy-view-v2-integration@5045540`. The [SDK guide](RUNTIME_SDK.md) contains the branch audit, architecture diagram, package specification, dependency boundaries, source inventory, API and reproduction commands. The [measurement record](runtime-validation.json) lists exact revisions and per-part results.

## Implemented

Creator and Playground use the shared assembly and export packages. Creator offers a review GLB with a matching manifest. Playground and external hosts use `Morphora.load` for independent playback. Both browser and headless paths validate input before reconstructing the character. The adapter exposes the imported scene, joint and socket lookups, meshes, materials, morphs, playback controls, diagnostics and disposal. A caller owns frame timing.

The SDK retains the existing asset and rig conventions. Both reference bodies expose 62 joints. A separate fixture has three joints and an attached crest, two different clips, different proportions and no optional morphs. Its playback, isolation, attachment and disposal tests exercise the generic loader.

## Measured reconstruction

The reference test loads current assets through the development registry, sets body mass to 0.18 and arm proportion to 1.02, and moves one body vertex by 1 mm on an isolated copy. It records the source, exports during playback with wireframe and a helper present, checks the live scene again, disposes the original and imports fresh bytes. It checks mesh indices, vertex correspondence, normals, UVs, colors, custom attributes, weighted joint indices, skin weights, inverse bind matrices, hierarchy, material assignments, base color texture pixels, morph targets and influences. It checks the entire vertex set, including jaw, neck, joints and attached hair. Index lanes with zero weight are canonicalized to zero.

| Before and after | Alex | Anya |
|---|---:|---:|
| Visible meshes | 4 → 4 | 4 → 4 |
| Bones | 62 → 62 | 62 → 62 |
| Authored motion clips | 5 → 5 | 0 → 0 |
| Maximum rest displacement | 0 mm | 0 mm |
| Height and floor differences | 0 mm | 0 mm |
| Maximum morph weight difference | 0 | 0 |
| Khronos errors / warnings | 0 / 0 | 0 / 0 |

The measured values use Float32 world positions. Static tolerance was 0.1 mm, animated tolerance 0.5 mm, height and ground tolerance 0.5 mm, and morph tolerance 0.0001. Neither character needed a tolerance change. Unused UV information messages are retained.

Each Alex clip ran at 0%, 10%, 25%, 50%, 75%, 90% and the clamped end frame. The largest difference by clip across the body, hair, shirt and shorts was as follows.

| Clip | Maximum displacement in mm |
|---|---:|
| Idle | 0.00001491 |
| Walk_Forward | 0.00005961 |
| Run_Forward | 0.00011921 |
| Sprint_Forward | 0.00001491 |
| Jump | 0.00000187 |

Anya's test uses the low twin tails. She has no authored locomotion in this source. Her separate rest and morph test does not establish retargeted motion quality. Static accessory attachment is covered by the synthetic fixture. Animated cloth simulation, retargeting and anime visual parity were outside this test.

## Checks and measurements

The browser measurement includes GLB parsing, SHA-256, Khronos validation and instance setup. Update is the average of 240 calls after resetting pose, with no renderer. Heap readings cover the whole browser page, including test arrays and garbage collection. They are snapshots, not attributable GPU memory or leak estimates.

| Chromium sample | GLB bytes | Export ms | Load ms | Update ms | JS heap before → after load, MiB |
|---|---:|---:|---:|---:|---:|
| Alex | 2,611,820 | 31.9 | 92.3 | 0.00458 | 62.0 → 53.5 |
| Anya | 3,541,432 | 26.9 | 54.2 | 0.00333 | 117.8 → 126.0 |

Production build, strict workspace typecheck, standalone example compilation, 41 unit tests, three Playwright tests, SDK round trips, StyleGuard build and 65 StyleGuard tests passed. A first attempt to share preview ports lost both servers during the run. The final isolated run used `CI=1 CREATOR_TEST_PORT=5393 PLAYGROUND_TEST_PORT=5394 pnpm test:e2e --output=test-results/ui`. StyleGuard initially detected a changed renderer source. Restoring its original bytes and testing the SDK ramp table against that source resolved the evidence mismatch without modifying approvals. Large Vite chunk warnings remain. Chromium logged a Three.Clock deprecation and GPU readback performance warnings. The separate StyleGuard dashboard browser suite and optional vision training were outside the executed checks.

The SDK checks reconstructed GLBs in Node and Chromium. It rejects a changed digest, incorrect sculpt topology and a production request using review sources. It verifies independent morphs, skeletons and mixers, and counts geometry disposal events while another copy remains usable. The StyleGuard extension checks slot and digest declarations, rig binding and clip names against each decoded export. Publication and visual review remain separate.

## Files

- Added the portable schema in `packages/shared-types/src/portable.ts`, shared pose drivers in `packages/character-assembler/src/upperFit.ts`, and importer, adapter, PNG support and validator declarations in `packages/character-runtime/src/{importer,portable,png,validator.d}.ts`.
- Added the [standalone example](../packages/character-runtime/examples/standalone.ts), browser harness in `apps/creator/tests/{sdk.mjs,roundtrip.ts}`, unit fixture in `tests/unit/runtime-sdk.test.ts`, and StyleGuard files `check-runtime.mjs`, `packages/validator-core/export.ts` and `tests/portable.test.ts`.
- Modified shared-types entry and tsconfig, asset-loader, asset-registry, assembler, exporter and runtime entries, runtime dependencies, root package scripts and lockfile. Updated Creator's export modal, motion provider, runtime bridge, upper-fit re-export and tsconfig. Updated Playground App, Playwright config and test server selection, and the StyleGuard registry.
- Added this report, SDK guide and JSON evidence. Generated sample GLBs and sidecars are review artifacts outside version control.

## Readiness

The reconstruction boundary is ready for Phase 2 renderer integration. The anime shader, signed approvals and legacy release inventory are unchanged. Standard GLB shading remains the fallback. No shader parity, approval, ZIP loader, new physics solver or engine ports are claimed. Production publication requires a trusted host lookup backed by signed StyleGuard records. Other body types, unsupported glTF features, the concurrent sculpt editor and live cloth service require separate integration tests. No review asset was promoted.
