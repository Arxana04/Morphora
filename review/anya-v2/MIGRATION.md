# Anya Versioning, Migration & External Authoring Guide (`female_base_v2`)

## 1. Asset Versioning Policy

- **Non-Destructive Isolation**: `assets/bodies/female/anya_body.glb` (`body_female_anya` v1.0.0, SHA-256 `175dcc7c4ca74b3f7b8cfc74283a2d880eeac5d16a47c4c6cd553606919c79cf`) and `styleguard/public/references/female.glb` remain untouched and recoverable (`review/anya-v2/anya-v1.glb`, `review/anya-v2/registry-v1.json`).
- **Candidate Revision (`female_base_v2`)**:
  - `review/anya-v2/female_base_v2.glb` (SHA-256 `cae3cfab6990a71a68b2ebce9cc3d7d19ddc95dafdc822467ddc45961d4f021b`)
  - `review/anya-v2/crew_tee.glb` (SHA-256 `678d11bfdf01a975684d3838432eec2492d6ba281df1eaf4719bb8a46171fc33`)
  - `review/anya-v2/shorts.glb` (SHA-256 `ebbd552087b2a4779b04814709f15a4ada541c9ea6df8ada888de6b346dcbdf1`)
- **Registry Promotion**: `assets/registry.json` and `styleguard/standards/legacy-inventory.json` are intentionally not altered until maintainer review signs the candidate bundle through StyleGuard's Ed25519 publication workflow (`styleguard/docs/RELEASE.md`).

## 2. Controlled v1 → v2 Character Config Migration

Implemented in `packages/shared-types/src/index.ts` via `migrateFemaleBodyV1ToV2(config, options)`:

- Leaves male configs and already-migrated configs untouched (`migrated: false`).
- Preserves `characterId`, `name`, `body.preset`, `body.height`, `body.morphs` (initializing `neckThickness` to `0.4`), `body.proportions`, `appearance.skinTone`, and compatible non-body slots.
- Maps `body.assetId` from `body_female_anya@1.0.0` to `body_female_anya_v2@2.0.0` and equips default modular `upperClothing` (`anya_crew_tee_v2`) and `lowerClothing` (`anya_shorts_v2`) when empty.
- Emits explicit user-facing warnings (`result.warnings`) stating that:
  1. Legacy v1 fused uniform appearance cannot be preserved verbatim because `female_base_v2` separates clothing into modular garments.
  2. Corrupted v1 face UVs and missing anatomical skin surfaces were repaired.
  3. Historical v1 StyleGuard validation approvals do not carry forward automatically to `female_base_v2`.

## 3. Optional External Sculpting / Authoring Workflow (Blender)

Note: `blender` is not installed in this environment, so `scripts/anya/cage.py` and `scripts/anya/build.py` construct the continuous closed quad manifold directly in Python/NumPy with exact Euler-verified topology (`V - E + F = 2`). If an artist later performs bespoke sculpting or subdivision in Blender:

1. Import `review/anya-v2/cage.obj` (pure quad manifold in metres, `+Y` up, `+Z` forward) alongside `review/anya-v2/female_base_v2.glb` (`AnyaBody` armature).
2. Keep the head/ear boundary and `Head` joint transform (`scale 1.12`, `world Y = 1.320 m`) unchanged so `Hair0.glb`–`Hair3.glb` and `physics.json` remain aligned.
3. Re-sculpt only inside Blender Sculpt Mode without breaking manifold quad loops around shoulders, elbows, wrists, fingers, hips, knees, ankles, and toes.
4. Re-export glTF 2.0 (`+Y` up, normalized weights, `j[w == 0] = 0`, 7 named morph targets) and re-run `node scripts/anya/test.mjs`, `node scripts/anya/render.mjs`, and `cd styleguard && node --import tsx ../scripts/anya/styleguard-validate.mjs` before signing.
