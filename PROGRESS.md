# Character Studio — Phase 1 Progress & Implementation Checklist

## Status Summary

- **Current Phase**: Phase 1 — Core Foundation (**Complete & Verified**)
- **Architecture Status**: Documented (`docs/ARCHITECTURE.md`, `docs/SKELETON_SPEC.md`, `docs/ASSET_COMPATIBILITY.md`, `docs/CHARACTER_SCHEMA.md`)

## Phase 1 Implementation Checklist

- [x] Inspect existing workspace and toolchain (`node v24.20.0`, `pnpm 12.29.0`)
- [x] Document architecture, skeleton spec (`humanoid_v1`), asset compatibility contract, and character schema v1
- [x] Scaffold pnpm monorepo (`apps/creator`, `apps/playground`, `packages/*`, `assets/`, `presets/`, `tests/`)
- [x] Implement `@character-studio/shared-types` (Zod schemas, bounds, migration, presets)
- [x] Implement `@character-studio/rigging` (`humanoid_v1` hierarchy, bone mapping, rig validation, skeletal proportion helpers)
- [x] Implement `@character-studio/asset-registry` (data-driven catalog, gender/preset queries, capability checks)
- [x] Implement `@character-studio/asset-loader` (cached GLTFLoader, AbortSignal cancellation, security validation, ref-counted disposal)
- [x] Implement `@character-studio/material-system` (skin tone overrides, wireframe/debug materials, texture memory estimation)
- [x] Implement `@character-studio/character-assembler` (skinned & rigid attachment assembly, morph target binding, height & proportion transforms)
- [x] Implement `@character-studio/character-exporter` (GLTFExporter clean-pose export, JSON import/export, GLB round-trip validation)
- [x] Implement `@character-studio/character-runtime` (`spawnCharacter` API)
- [x] Create and validate temporary development rigged GLB body assets (`base_male_dev.glb`, `base_female_dev.glb`) with `humanoid_v1` skeleton & morph targets
- [x] Build `apps/creator` studio UI (dark theme, 3D viewport, camera/lighting presets, inspection modes, Base Body inspector, undo/redo, IndexedDB persistence, JSON/GLB export, perf stats)
- [x] Build `apps/playground` independent verification scene (load config, spawn via runtime, load exported GLB, side-by-side comparison & inspection)
- [x] Write & run Vitest unit/integration tests and Playwright browser E2E verification

## Verification Results

- `pnpm build`: Passed across all 8 workspace packages and both Vite apps (`apps/creator`, `apps/playground`).
- `pnpm typecheck`: Passed (`tsc --noEmit` across all packages and apps).
- `pnpm test` (Vitest): 3 test files, 8/8 tests passed (schema & registry validation, security bounds, `humanoid_v1` rig validation on male/female GLBs, ref-counted cache & cancellation, `spawnCharacter`, morph/height/preset updates, GLB export round-trip, missing-asset error handling).
- `pnpm test:e2e` (Playwright): 2/2 browser E2E tests passed with 0 console/page errors across Creator Studio (camera presets, Persp/Ortho, wireframe/rig, disabled unsupported morphs, gender switch, undo/redo, IndexedDB save/reload/open, JSON import/export, GLB export) and Testing Playground (runtime spawn vs exported GLB side-by-side comparison).

## Asset Requirements & Known Limitations

- **Production Base Bodies (Missing)**: Production sculpted semi-realistic anime male and female GLB models are not yet supplied. Phase 1 uses clearly labeled temporary development rigged GLB meshes (`assets/bodies/male/base_male_dev.glb`, `assets/bodies/female/base_female_dev.glb`, 2,528 tris each, 26 `humanoid_v1` bones, 6 morph targets).
- **Unsupported Morphs**: `neckThickness` is intentionally omitted from the temporary dev GLBs and is visibly disabled in the inspector with a `Missing in asset` badge rather than simulated.
- **Future Categories**: Face, Hair, Eyes, Skin textures, Upper/Lower Clothing, Footwear, Accessories, Weapons, Materials, Animation, and Physics show structured Phase 2–4 empty states until compatible assets are registered.

## Next Development Steps (Phase 2)

1. Author and register production semi-realistic anime male and female master base meshes (`humanoid_v1`, `~15k–30k` tris, full facial/body morph targets including `neckThickness`).
2. Add modular `assets/faces/`, `assets/eyes/`, and `assets/hair/` GLB libraries with thumbnails and compatibility metadata in `assets/registry.json`.
3. Enable Face, Hair, Eyes, and Skin inspectors in `apps/creator` using the existing `ModularCharacterAssembler.setAsset()` pipeline.

## Hardening Pass (2026-12-18)

Fixes, each covered by a regression test in `tests/unit/robustness.test.ts`, `creator-store.test.ts` or `character-db.test.ts`:

- **Asset URLs**: `isSafeAssetUrl` now rejects percent-encoded traversal (`%2e%2e`), backslashes, empty/`.` segments, control characters and malformed escapes.
- **Asset loader**: an aborted caller stops waiting at once without cancelling the shared in-flight load; `release()` decrements the entry it was cloned from (a stale handle can no longer corrupt a reloaded entry's ref count); oversized `Content-Length` and truncated GLB headers are rejected before parsing; parsed scenes are disposed if inspection fails.
- **Assembler**: every asset acquired for a failed or superseded `loadCharacter` is released (no leaked ref counts); `setAsset` validates slot ↔ category, caps accessories at 16, and drops results that a newer load superseded; non-finite slider values are ignored; skinned bounding boxes are invalidated so height normalization and `getBoundingBox()` stay exact; `instance.config` tracks in-place preset switches; `setMaterialProperty('accessories', …)` reaches every accessory.
- **Registry**: the first entry for an `id@version` wins (the documented override pattern) and shadowed copies no longer appear twice in listings; malformed registry JSON gives a clear error.
- **Runtime**: a failed registry fetch is no longer cached forever (both `spawnCharacter` and the creator's `runtimeBridge`).
- **Creator store**: NaN/out-of-range slider input and malformed skin tones can no longer produce a config that fails to save or export; `resetMorph` uses the declared default; edits made during an in-flight save stay marked unsaved.
- **Storage**: IndexedDB connections are closed after each transaction; corrupt saved rows are skipped instead of crashing the library.
- **Ids**: character ids carry a random suffix, so two created in the same millisecond no longer collide.
- **Tooling**: `pnpm typecheck` works on a clean checkout (builds package types first) and now also typechecks `tests/`; `pnpm check` runs typecheck + unit tests.

Verification: `pnpm check` (clean) ✅ · `pnpm test` 61/61 ✅ · `pnpm build` ✅ · `pnpm test:e2e` 3/3 ✅ · `styleguard` 47/47 ✅

## AI Assistant (MCP) + Image → 3D (2026-12-18)

- New brand: `apps/*/public/morphora-logo.svg`, `MorphoraMark` / `MorphoraWordmark` components.
- `packages/morphora-mcp`: dependency-free MCP server (12 tools) + bridge inside the Vite dev/preview
  server. Claude Code (`.mcp.json`), Codex and Antigravity connect over stdio; the studio tab executes
  commands over SSE. Token in `.morphora/agent.json` (0600, git-ignored); browser endpoints are
  same-origin only; commands go to the most recently focused tab.
- Image → 3D panel: reference photo (card or overlay), img2threejs prompt, self-contained GLB import
  (`parseUntrustedGlb`: no external URIs, size/triangle/texture limits) attached to rig sockets.
- UX: grouped sidebar (Create / Customize / Coming soon), working "Copy runtime code", AI activity log.
- Verified: 95 unit tests, `pnpm build`, 4/4 E2E (incl. agent round-trip + unsafe GLB rejection),
  and a real MCP stdio session against `pnpm dev:creator`.

## Website, premium theme and project health (2026-12-18)

- **Landing page** (`apps/creator/src/site`): hash-routed (`#/` site, `#/studio` studio) so it runs on GitHub Pages without rewrites. Shader skyline hero, live 3D character, product shot, story, Image → 3D, AI and developer sections. Routes and the hero character are lazy-loaded (entry chunk 1,575 kB → 817 kB).
- **Theme**: professional violet `#7C5CFF` + magenta `#E040FB` on near-black `#0A0910`; Inter + Unbounded self-hosted; refreshed logo (`docs/brand/`).
- **Sub-path hosting**: `MORPHORA_BASE=/Morphora/` build; `setAssetBaseUrl`/`resolveAssetUrl` in shared-types. The AI bridge is skipped on non-local hosts.
- **Repo health**: MIT `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, issue/PR templates, Dependabot, CI (check, build, sub-path build, E2E), CodeQL, dependency review, Pages deploy workflow.
- **Scripts**: `scripts/capture-site-assets.mjs` (builds the original netrunner test character "Nyx Vale" through the MCP bridge and captures `public/site/studio.jpg`), `scripts/render-brand.mjs` (README banner and logo).
- **Tests**: `tests/e2e/landing.spec.ts` (render, navigation, deep links, mobile overflow), `tests/unit/site-routing.test.ts`. The AI-bridge E2E spec runs after the others so studio tabs don't collide.
- **Hero rework (same day)**: the 3D model is gone; the skyline shader renders as two layers (sky + far city, then near towers + fog) with the giant wordmark between them. Scroll effects (`site/scrollFx.ts`, CSS-variable driven, off under reduced motion): wordmark sinks behind the city, studio shot tilts into place, word-by-word statement, sticky how-it-works, parallax cards, tool marquee, reading-progress bar, hide-on-scroll nav. New footer with link columns and a giant fading wordmark.
- **Studio restyle**: new start screen with real renders of each base body (`public/site/archetype-*.jpg`, from `scripts/capture-site-assets.mjs`), floating rounded panels, gradient primary actions, glowing slider thumbs, viewport vignette, brand fonts app-wide; Anime Models page aligned.
