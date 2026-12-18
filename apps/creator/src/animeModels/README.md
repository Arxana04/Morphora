# Anime models in Creator

## Studio integration

In the local development server, choose **Anime models → Open in Studio**. Each entry is an experimental revision (0.1.0) with a stable body ID. Source preview remains available for the earlier projects. Existing preview edits keep their original joint and mesh addressing. They cannot be replayed on a different topology.

The loader acquires the exact v2 reference through the shared loader. It copies the retained skin streams, including UVs, weights, joints and relative morphs. It removes the donor portrait and hair, extends the final complete neck loop inside the source head and caps it. The original portrait is a separate head-bound mesh. This seam has not had artist review. Character heights and skin palettes use the source definitions. Torso cross sections are estimated. No change is written to the donor meshes, original cages, rig or animation files.

**Outfit controls** are in Hair, Upper Clothing, Lower Clothing, Footwear and Accessories. Each slot has an independent asset ID, material tint and GLB export. Body only clears the slots. Use the main GLB export in this state for the protected base. Restore outfit reapplies the initial outfit. The dark training suit is permanent vertex color. Costume batches exclude the original proxy skin. The Kakashi and Sakura hand coverings follow the native fingers. Kakashi's nose and mouth under the mask are reconstructed.

The fit maps each limb into its corresponding bind segment and copies skin weights and named morph deltas from nearby body samples. This is an initial correspondence. It does not guarantee clearance or separate every garment in a layered outfit. Hair uses the Head joint and a per-lock flexibility field that pins the scalp and grades exposed tips. No secondary simulation is certified. The developer inspection and sculpt tools use the same body object as the main viewport. Applied native sculpt layers are stored in the local IndexedDB project alongside the config and gated by asset ID, version and topology. Config JSON alone does not carry sculpt buffers.

### Sculpting and fitting

Use **Shift+S** to open the sculpt workspace. Head and face sliders deform the portrait from its original coordinates. The same field updates hair, masks and forehead protectors. The face remains a separate mesh. Freehand brushes operate on the body surface. Outfit vertices follow the displacement of their original skin sample during edits and snapshot replay. This method preserves the initial offset but cannot guarantee clearance at folds, intersecting panels or extreme poses.

### StyleGuard reference export

The outfit panel's **Export StyleGuard reference GLB** creates a neutral 0.2.1 candidate. The Studio project, regular GLB export and individual item exports retain their existing v2 setup. The reference exporter checks the SHA-256 digest of the pinned v1 asset, keeps only its skeleton and transforms each position, normal and relative morph delta into that skeleton's rest frame using the original skin influences. It remaps joint indices by name. The reference skeleton intentionally omits the live height scale, skeletal proportions, posed transforms and animation clips. It is for technical review. Save the Studio project to continue editing.

## Technical review

Run the following from the repository root with an empty output directory. The output uses the reference exporter and includes the equipped GLBs, protected bases, individual wardrobe parts and metadata for validation. These are review candidates only.

```sh
export NATIVE_CAST_DIR="$(mktemp -d)"
pnpm exec vitest run tests/unit/native-cast.test.ts
node styleguard/bin.mjs validate "$NATIVE_CAST_DIR" --recursive --json > "$NATIVE_CAST_DIR/report.json"
pnpm test:e2e native-cast --workers=1
```

The native test checks the closed edge incidence of the torso and limbs, bone count, normalized weights, morph correspondence, shoulder and torso brush strokes, undo, redo, exact snapshot replay and GLB reimport. The browser test exercises each gallery entry, body-only state, original outfit, Saved Projects reload, export, clay and wireframe. See [review results](REVIEW.md). Development candidates are excluded from the production registry.

## Source preview and attribution

The existing Anime models gallery lazily loads a joint-based scene in the Creator canvas. Preview images are neutral renders of the procedural meshes. The body underneath the costume is an inferred, segmented preview with a training layer. It has no reviewed anatomical continuity, canonical weights, or garment fit. Layer controls switch joint batches, including skin in some costume sections. They are not independent wardrobe assets.

Recovered from Morphora 6022936, derived from [JayDev-27/anime-world at 15c0cca](https://github.com/JayDev-27/anime-world/tree/15c0cca602549169fe0061f8c452bb64d53d7d17/src) under the [MIT notice](source/LICENSE). Compared the source paths against 21f3e63. The code license does not establish rights to the franchise characters.

The typed adapter calls the neutral builders derived from leaf/cast/shinobi and story/ensemble. It deliberately excludes game effects and clips. The preview uses a Three.js shader. GLB uses standard vertex-colored materials and the edited pose as rest pose with one influence per vertex. These exports do not satisfy humanoid_v1. Keep them outside the publication registry.

## Source preview review status

The two source pipelines use head and limb groups with per-joint colored geometry. Costume builders also supply exposed skin. A visibility change exchanges batches with prebuilt inferred anatomy. Pull, push and tint act on the selected batch. Local drafts and named Saved projects copies preserve the ordered edits against the exact source revision. A named copy is a snapshot. Choose Save a copy again after changing it.

Neutral candidate export validation uses the production export function. Set CAST_EVIDENCE_DIR to an existing empty directory when running the anime-models unit tests, then run `node styleguard/bin.mjs validate "$CAST_EVIDENCE_DIR" --recursive --category body --json`. Run the gallery Playwright test with CAST_VIEWS=1 to capture the six camera angles.

All eight candidates pass Khronos glTF validation. They fail the StyleGuard body profile on metadata, triangle budget, topology and rig. No humanoid_v1 sidecar is supplied because it would misrepresent these bindings. The standard material normalizes vertex channels above one using the maximum channel in that mesh. The original multiplier is in primitive extras.colorScale when needed.

The active development reference sources are review/alex-v2/creator-dev/male_base_v2.glb and assets/bodies/female/female_base_v2.glb. Reading the first skin primitive and its inverse bind accessor gives the following measurements. These are render meshes, not authoring cages or contact shells.

| Reference | Vertices | Triangles | Morph targets | Inverse binds | Multi-influence vertices |
|---|---:|---:|---:|---:|---:|
| Alex v2 | 7,509 | 14,769 | 7 | 62 | 3,185 |
| Anya v2 | 7,065 | 13,784 | 13 | 62 | 2,667 |

Both have weight sum errors below 0.00000005. Their arm bind frames differ. The source cast uses a hip pivot at local y=0.957 m under a character-specific scale, a single body pivot and no comparable weighted spine. Renaming joints or substituting one reference's bind matrices for the other's would invalidate the rest pose. The native path uses the weighted v2 meshes. Garment retopology and independent review remain outstanding. Do not route these scenes through production animation, anatomical measurements or garment fitting as validated bodies.
