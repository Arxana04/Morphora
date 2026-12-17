# Native Studio 0.1.0 and reference exports 0.2.1

These results cover the local development action **Open in Studio**. The original source-preview results are recorded separately below. PASS applies only to the named check.

| Capability | Naruto | Sasuke | Kakashi | Sakura | Itachi | Hinata | Tsunade | Annie |
|---|---|---|---|---|---|---|---|---|
| Gallery and Studio entry | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Original portrait geometry | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Native anatomical reconstruction | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Closed trunk and limb edge incidence | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Clay and wireframe controls | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 62-bone skeleton | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Normalized weights and multibone deformation inputs | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Manual shoulder and waist strokes, undo and redo | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Applied sculpt replay against exact bind positions | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Removable hair | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Removable upper outfit | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Removable lower outfit | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Removable footwear batch | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Independent accessories | PARTIAL | NOT IMPLEMENTED | PARTIAL | NOT IMPLEMENTED | PARTIAL | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Automatic garment fitting | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Saved project and morph reload | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Equipped and per-slot GLB round trips | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Portrait width, undo, redo and replay | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Garment response and exact position replay | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| StyleGuard technical validation of reference exports | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| StyleGuard publication review | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Visual verification | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Full motion and clearance matrix | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

Motion checks sampled 105 frames each for Naruto, Sakura, Itachi, Tsunade and Annie. All ten clips on each need review. Sasuke, Hinata and Kakashi exceeded the motion safety budget and were skipped.

## Measurements from exported skin primitives

| Reference | Characters | Vertices | Triangles | Multi-influence vertices | Morph channels |
|---|---|---:|---:|---:|---:|
| Alex v2 | Naruto, Sasuke, Kakashi, Itachi | 5,195 | 10,386 | 3,173 | 7 |
| Anya v2 | Sakura, Hinata, Tsunade, Annie | 4,455 | 8,906 | 2,643 | 13 |

Each edge in the protected trunk and limbs has two opposite directed uses. The original head is attached separately and the extended neck is sealed inside it. These measurements exclude portrait, hair and clothing. They do not imply a welded head seam. The four profile variants per reference have different height, width and depth settings. Individual anatomy and dimensions still need artist review.

Clothing results cover the named slots. Coats, belts, gloves and several decorations remain grouped. Fit transfers morph deltas and skin weights from nearby surface samples. Some joins, shoulders and footwear show gaps or intersections. No approval is claimed for arbitrary poses, morph extremes, secondary hair motion or automatic refitting after every sculpt.

Use the native export test to produce eight equipped characters, eight protected bases, 32 wardrobe items and four head accessories. StyleGuard results apply only to those candidate files. The registry stays development-only.

### Technical review of reference exports

All 52 revision 0.2.1 reference candidates returned PASS_TECHNICAL and REVIEW_REQUIRED. The validator checked the pinned v1 binds. This result applies only to the neutral candidate files. The earlier direct v2 exports failed the v1 compatibility check and remain separate. No validation rule or reference was changed.

The eight equipped candidates produced 96 StyleGuard renders across six production and six geometry views per character. The review still requires independent artistic approval, provenance checks and clearance review. There were triangle-budget warnings on 39 candidates, topology warnings on 21, self-contact warnings on 24 and surface-contact warnings on 23. Some reference sleeves touch skin. Layered clothing and the rigidly weighted portraits still have disconnected surfaces.

## Legacy source preview review

These results apply to the existing Anime models gallery on localhost. Each row uses the same source revision. The visual review covers the neutral dressed character at six angles. It excludes deformation, animated clearance, and artist approval.

| Capability | Naruto | Sasuke | Kakashi | Sakura | Itachi | Hinata | Tsunade | Annie |
|---|---|---|---|---|---|---|---|---|
| Visible in Anime models | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Source geometry extracted | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| Native anatomical mesh | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Clay preview | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Skeleton | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Skin weights | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Mesh sculpting | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable hair | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable upper clothing | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable lower clothing | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable footwear | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Removable accessories | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Automatic garment refitting | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| Save and load | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| GLB export | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| StyleGuard validation | FAILED | FAILED | FAILED | FAILED | FAILED | FAILED | FAILED | FAILED |
| Visual verification | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL | PARTIAL |
| Animated deformation | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

## What the checks establish

- Geometry comes from the procedural source. The inferred body is segmented and does not meet the continuous native anatomy requirement.
- The clay and wire controls affect the current meshes. Sculpting is limited to local push and pull. Layer controls hide or exchange batches. No garment has been certified as an independent wearable.
- Browser snapshots retain edit commands. Export covers visible geometry and rigid rest-pose bindings. Edited GLBs were reimported and compared vertex by vertex. No humanoid animation compatibility is claimed.
- The body profile rejected all eight equipped candidates. No sidecar asserts a humanoid_v1 skeleton. No separate wearable was submitted.

## Neutral equipped GLBs

| Character | Triangles | Connected components | Degenerate triangles | Khronos errors |
|---|---:|---:|---:|---:|
| Annie.glb | 61234 | 232 | 184 | 0 |
| Hinata.glb | 93903 | 310 | 184 | 0 |
| Itachi.glb | 69826 | 214 | 36 | 0 |
| Kakashi.glb | 77206 | 5034 | 252 | 0 |
| Naruto.glb | 75342 | 1462 | 36 | 0 |
| Sakura.glb | 58996 | 1373 | 36 | 0 |
| Sasuke.glb | 83253 | 207 | 36 | 0 |
| Tsunade.glb | 64081 | 229 | 224 | 0 |
