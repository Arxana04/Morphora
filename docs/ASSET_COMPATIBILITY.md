# Asset Compatibility Contract & Missing Production Assets

## 1. Asset Metadata Contract

Every registered asset in `assets/registry.json` is validated against `AssetMetadataSchema` in `@character-studio/shared-types`:

- `id` (`string`): Unique stable identifier (e.g., `body_male_master_001`).
- `version` (`semver`): Semantic version so saved characters bind deterministically.
- `name` (`string`): Display name (sanitized plain text, no HTML).
- `category` (`body | face | hair | eyes | skin | upperClothing | lowerClothing | footwear | accessories | weapons | animations | physics | materials`).
- `gender` (`('male' | 'female')[]`): Compatible gender categories.
- `modelUrl` (`string`): Relative safe asset path (`/assets/...`) or validated same-origin URL.
- `rigVersion` (`'humanoid_v1'`): Required skeleton convention.
- `attachmentType` (`'skinned' | 'rigid'`): Assembly binding strategy.
- `compatibleBodyPresets` (`string[]`): Preset IDs supported by this asset.
- `supportedMorphs` (`string[]`): Morph target names **actually verified** to exist in the GLB. Never declare morphs absent from the asset.
- `defaultMorphs` (`Record<string, number>`): Clamped `[0, 1]` defaults.
- `supportedProportions` (`string[]`): Skeletal proportion adjustments supported safely by the rig.
- `assetQuality` (`'production' | 'temporary_dev'`): Distinguishes temporary development meshes from production anime assets.
- `limitations` (`string[]`): Explicit list of known limitations for temporary assets.
- `status` (`'available' | 'missing' | 'deprecated'`): Only assets whose `.glb` file exists and passes validation may be marked `'available'`.

## 2. Security & Reliability Bounds

- **Allowed file types**: `.glb`, `.gltf`, `.json` (validated by extension and GLB magic header `0x46546C67` for binary GLB).
- **Max GLB file size**: `50 MB`.
- **Max JSON import size**: `1 MB`.
- **Max triangle count per character**: `250,000` triangles.
- **Max texture dimension**: `4096 x 4096`.
- **URL validation**: Reject `javascript:`, `data:text/html`, arbitrary remote origins in untrusted config imports; only allow registered `assetId` references or safe relative `/assets/` paths.
- **Metadata sanitization**: Strip/escape HTML tags; never render metadata with `dangerouslySetInnerHTML`.

## 3. Missing Production Assets (Phase 1 Inventory)

Because no production semi-realistic anime 3D character `.glb` files exist in the workspace initially:

1. **Missing Production Base Bodies (`assets/bodies/male/*`, `assets/bodies/female/*`)**:
   - Required: High-resolution semi-realistic anime male & female master base meshes (`~15k-30k` tris each), clean edge-loop facial topology, PBR/MToon-compatible skin & neutral base garment UVs, `humanoid_v1` armature, and sculpted morph targets for all 5 body presets per gender (`slim`, `lean`, `athletic`, `muscular`, `heavy` for male; `petite`, `slim`, `athletic`, `strong`, `full_bodied` for female) plus `bodyMass`, `muscularity`, `shoulderWidth`, `chestWidth`, `waistWidth`, `hipWidth`, `neckThickness`.
   - **Phase 1 Mitigation**: Two clearly labeled **temporary development rigged GLB assets** (`assets/bodies/male/base_male_dev.glb` and `assets/bodies/female/base_female_dev.glb`) are generated offline as static `.glb` files using continuous anatomical cross-section lofting (not spheres/cylinders), rigged to the full 24-bone `humanoid_v1` skeleton with smooth skinning and genuine GLB morph targets (`bodyMass`, `muscularity`, `shoulderWidth`, `chestWidth`, `waistWidth`, `hipWidth`).
   - Marked explicitly in metadata and UI as `assetQuality: "temporary_dev"` with documented limitations.
2. **Future Phase Asset Libraries (Pending)**:
   - `assets/faces/*` (Phase 2)
   - `assets/hair/*` (Phase 2)
   - `assets/eyes/*` (Phase 2)
   - `assets/clothing/*`, `assets/footwear/*`, `assets/accessories/*` (Phase 3)
   - `assets/weapons/*`, `assets/animations/*` (Phase 4)
