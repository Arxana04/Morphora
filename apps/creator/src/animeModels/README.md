# Experimental cast

The existing Anime models gallery lazily loads a joint-based scene in the Creator canvas. Preview images are neutral renders of the procedural meshes. The body underneath the costume is an inferred, segmented preview with a training layer. It has no reviewed anatomical continuity, canonical weights, or garment fit. Layer controls switch joint batches, including skin in some costume sections. They are not independent wardrobe assets.

Recovered from Morphora 6022936, derived from [JayDev-27/anime-world at 15c0cca](https://github.com/JayDev-27/anime-world/tree/15c0cca602549169fe0061f8c452bb64d53d7d17/src) under the [MIT notice](source/LICENSE). Compared the source paths against 21f3e63. The code license does not establish rights to the franchise characters.

The typed adapter calls the neutral builders derived from leaf/cast/shinobi and story/ensemble. It deliberately excludes game effects and clips. The preview uses a Three.js shader. GLB uses standard vertex-colored materials and the edited pose as rest pose with one influence per vertex. These exports do not satisfy humanoid_v1. Keep them outside the publication registry.

## Review status

The two source pipelines use head and limb groups with per-joint colored geometry. Costume builders also supply exposed skin. A visibility change exchanges batches with prebuilt inferred anatomy. Pull, push and tint act on the selected batch. Local drafts and named Saved projects copies preserve the ordered edits against the exact source revision. A named copy is a snapshot. Choose Save a copy again after changing it.

Neutral candidate export validation uses the production export function. Set CAST_EVIDENCE_DIR to an existing empty directory when running the anime-models unit tests, then run `node styleguard/bin.mjs validate "$CAST_EVIDENCE_DIR" --recursive --category body --json`. Run the gallery Playwright test with CAST_VIEWS=1 to capture the six camera angles.

All eight candidates pass Khronos glTF validation. They fail the StyleGuard body profile on metadata, triangle budget, topology and rig. No humanoid_v1 sidecar is supplied because it would misrepresent these bindings. The standard material normalizes vertex channels above one using the maximum channel in that mesh. The original multiplier is in primitive extras.colorScale when needed.

The active development reference sources are review/alex-v2/creator-dev/male_base_v2.glb and assets/bodies/female/female_base_v2.glb. Reading the first skin primitive and its inverse bind accessor gives the following measurements. These are render meshes, not authoring cages or contact shells.

| Reference | Vertices | Triangles | Morph targets | Inverse binds | Multi-influence vertices |
|---|---:|---:|---:|---:|---:|
| Alex v2 | 7,509 | 14,769 | 7 | 62 | 3,185 |
| Anya v2 | 7,065 | 13,784 | 13 | 62 | 2,667 |

Both have weight sum errors below 0.00000005. Their arm bind frames differ. The source cast uses a hip pivot at local y=0.957 m under a character-specific scale, a single body pivot and no comparable weighted spine. Renaming joints or substituting one reference's bind matrices for the other's would invalidate the rest pose. A native skin, garment retopology and independent review are outstanding. Do not route these scenes through production animation, anatomical measurements or garment fitting as validated bodies.
