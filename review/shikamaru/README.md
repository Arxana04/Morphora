# Shikamaru 1.0.0 · experimental Studio review

Run `pnpm dev:creator` and choose **Anime Models → Base Models → Shikamaru**. In **Shared library**, choose **Shikamaru** as the source. The vest is under Accessories so that it can sit over a separate top. The regular Studio motion controls drive Alex’s rig.

## Source and reconstruction

The dev bridge derives body_male_alex_v2@2.0.0 from body_male_alex@1.0.0 and loads review/alex-v2/creator-dev/male_base_v2.glb. The recipe uses male_lean, 1.70 m, neutral morph offsets and default proportion factors. The source body primitive has 7,509 positions and 14,769 triangles. The root scale is 0.95. The generator reads the original 62 joints and inverse binds and copies nearest vertex weights and seven relative position targets (body mass, muscularity, shoulder width, chest width, waist width, hip width and neck thickness). Dimensions in scripts/shikamaru.mjs are estimates in bind metres using +Y up, +Z front, +X character left. They are not certified clearances.

- Recipe and inventory in apps/creator/src/animeModels/shikamaru.json. Each key resolves to shikamaru_KEY at the recipe version. The Studio store expands the defaults into ordinary editable slot references. Shikamaru.json is a saved configuration.
- Rebuild with `node scripts/shikamaru.mjs && node scripts/shared-library.mjs --write && node scripts/shared-library.mjs`. Check assets/registry.json and assets/shikamaru/. Run `node scripts/shikamaru-review.mjs` with the development server on port 5173. The six camera names refer to Studio buttons.
- Generate export and transfer evidence with `LIBRARY_REPORT=review/shikamaru pnpm exec vitest run tests/unit/shared-library.test.ts`. Alex.json and Anya.json are test ledgers. Alex.glb and Anya.glb are mixed library fixtures, **not** the requested Shikamaru transfer examples.

## Inventory and limits

Reused Alex body, skin, rig, expression system, animation controls, editable head parameters, shared library and fitting adapter. New cut and eye profiles and ten wearable GLBs cover hair, shirt, mesh, vest, trousers, sandals, studs, armband, straps and pouch. The tie is part of the hair. The collar, shoulder panels, zipper, pockets and spiral belong to the vest. Independent hardware controls, eyebrows, nose, mouth, per-item thumbnails and ponytail dynamics remain unresolved. The provided turnaround guided the geometry. Artwork redistribution permission has not been established.

An experimental picker entry means the adapter can attempt a fit. It does not certify intersections, animation, silhouette or recipient fidelity. The project JSON retains editable slots. GLB preserves evaluated rigged geometry. Studio brush history, blink controls, shader behavior and library editing require the editor. No StyleGuard approval is implied.

## Files touched for this preset

- apps/creator/src/animeModels/shikamaru.json, apps/creator/src/store/useCreatorStore.ts, apps/creator/src/components/StartScreen.tsx and apps/creator/src/components/SharedLibrary.tsx
- packages/shared-types/src/index.ts, packages/character-assembler/src/index.ts and packages/character-assembler/src/head.ts
- scripts/shikamaru.mjs, scripts/shared-library.mjs, assets/registry.json and assets/shikamaru/*.glb
- tests/unit/shared-library.test.ts, tests/e2e/anime-gallery.spec.ts, scripts/shikamaru-review.mjs, scripts/shikamaru-transfers.mjs and review/shikamaru/

The existing feature branch had outstanding edits including the native loader, fitting code, registry and library tests. This list describes the preset work only. Other edits were observed during review.

## Verification log

- `node scripts/shared-library.mjs --write && node scripts/shared-library.mjs` produced 109 shared entries. Twelve belong to this recipe.
- `pnpm build` and `pnpm typecheck` passed. Vite warned about chunk size.
- `pnpm test` initially passed 102 of 103 tests. The Anya sculpt timing assertion failed under load. `pnpm exec vitest run tests/unit/mesh-sculpt.test.ts` passed all three in isolation.
- `LIBRARY_REPORT=review/shikamaru pnpm exec vitest run tests/unit/shared-library.test.ts` passed all 17. Both recipient ledgers contain 109 successful entries. Neither ledger tests every pose or certifies appearance.
- `(cd styleguard && ./node_modules/.bin/vitest run tests/shared-library.test.ts tests/anime-v2.test.ts tests/blink.test.ts)` passed eight tests.
- `pnpm exec playwright install chromium` completed. `pnpm test:e2e --workers=2 --output=/tmp/shikamaru-e2e` timed out on gallery and cloth. Stopped during head testing with nine tests unrun. A focused retry reloaded twice during assembly. With Vite live reload isolated, `pnpm test:e2e tests/e2e/anime-gallery.spec.ts -g Shikamaru --workers=1 --output=/tmp/shfocused` passed opening, removing the vest and undoing.
- JSON migration preserved all 12 slots and the lean preset. The neutral GLB passed validateExportedGlb. Its 21 skin records share 62 distinct joint nodes and it has no animation clips. No independent DCC round trip or posed export was verified.
- `pnpm test --maxWorkers=1` passed 103 of 104. Anya sculpt averaged 28.54 ms against the 25 ms limit. No threshold changed.
- `node scripts/shikamaru-transfers.mjs` captured Alex with hair and vest and Anya with eyes, vest and pouch through the Studio picker. The initial Anya view revealed stray arm weights. Regional sampling now constrains the vest to hips, spine, chest, upper chest and neck and the pouch and straps to the right thigh. The second Anya capture no longer shows the arm stretch. The remaining shoulder overlap and garment sizing need review.
- After regeneration, `LIBRARY_REPORT=review/shikamaru pnpm exec vitest run tests/unit/shared-library.test.ts -t 'Shikamaru|exercises every shared'` passed three tests with 14 filtered out. This refreshed both ledgers and the neutral export. The broader checks above predate the final weight change.
