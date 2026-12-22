# Naruto V2 · 2.1.0 candidate

Technical validation passed with warnings. Artistic review remains open. The [local Anime Models preview](http://localhost:5173/?model=naruto-v2#/studio) loads the review GLB using the manifest digest and isolated edit history. Its thigh weights are already fitted. The shipped Naruto V2 route still resolves through the legacy exception in collections.ts to the pinned studio-cast/Naruto.glb. Keep that revision available for existing saves. The shared Alex body, V1 builders and publication registry are unchanged.

## Sources and review checkpoints

The Studio recipe naruto@4 is recorded in the original project JSON. Its original editable cages and local recipe implementations are absent. The generator reads that exact GLB by digest, applies deterministic changes in bind space, and retains its original primitive order. Naruto.project.json records the candidate settings. For independent playback use Naruto.manifest.json with Naruto.glb. The manifest lists the eleven separately loadable review assets and their hashes. Facial linework remains a single atlas, with SVG paths for independent authoring. The baked back badge stays in the jacket.

| Checkpoint | Before | Candidate | Review focus |
|---|---|---|---|
| A | [Face](evidence/before/face.png) | [Face](evidence/after/face.png) · [Uncovered](evidence/after/uncovered.png) | Jaw, cheek, nose bridge, eyebrow and iris shapes. Inspect atlas blink closure and expressions manually. |
| B | [Hair](evidence/before/hair.png) | [Hair](evidence/after/hair.png) · [Band](evidence/after/hairBand.png) | Clump taper, temple clearance and tail curve. Wind and collision response remain unverified. |
| C | [Jacket](evidence/before/jacketWorn.png) | [Jacket](evidence/after/jacketWorn.png) · [Sleeves](evidence/after/upper.png) | Dark sleeves, ribbing, shoulder fit, compression and emblem color. The waist and sleeves still need sharper fold breaks. |
| D | [Lower body](evidence/before/lower.png) | [Lower body](evidence/after/lower.png) · [Walk](evidence/after/Walk_Forward.png) | Baked thigh and pouch weights, knee and ankle shaping. Existing footwear, cuff, pouch and wrap designs retained. No separate rear utility bag added. |
| E | [Full](evidence/before/full.png) | [Full](evidence/after/full.png) · [Lighting](evidence/after/lighting.png) · [Sprint](evidence/after/Ninja_Sprint.png) · [Attack](evidence/after/attack.png) | Matched cameras, six angles and twelve light azimuths. Contact sheets use Creator illustration with the exported meshes. No preview-only skin masking or trouser refit. |

## Compatibility and evidence

- The original export stored saved pose offsets on the bones. The source inverse binds already match the 62-joint male 2.0.0 StyleGuard reference. The generator restores the corresponding local transforms and removes the old root scale. The project keeps the 1.69 m target. The canonical leg scale is 1.0. Do not treat the target as measured height.
- Both exports contain 55,774 vertices, 100,827 triangles, 11 meshes and 11 materials. Both render in 22 calls with outline passes. GLB size changed from 7,977,616 to 7,996,612 bytes. No claim of improved frame time. The [baseline](evidence/before/geometry.json) and [candidate](evidence/after/geometry.json) record bind, topology, skinning, UV and landmark evidence.
- [AniGuard](evidence/after/motions.json) checks eleven clips supplied at runtime. Each sheet samples start, 10%, 25%, 50%, 75%, 90% and end. The interactive attack has a separate time sequence. The GLB contains no baked motion clips, consistent with the source. Separate crouch, arm raise and twist diagnostics remain unverified.
- [Khronos](evidence/khronos.json) reports zero errors and warnings for the assembly and eleven parts. SDK reconstruction verifies hashes and morph editing. Pose reset preserves body settings. Restore the original morph values explicitly. The standalone SDK uses PBR fallback without live fitting.
- [StyleGuard](evidence/Naruto.glb-0d93409ff909/report.txt) flags the 20,000 triangle budget and PBR hair. Physics sampling exceeded the safety budget. Base layering does not apply. Standardized previews, independent classifier and visual feature scoring were skipped. Blink, hair motion, cloth collision, live sculpt refits, manual export appearance and production approval remain unverified. Shared library publication requires separate review and registration.

## Reproduce from the repository root

Use the repository dependencies, StyleGuard dependencies, Playwright Chromium and Python with NumPy and SciPy. The committed PNG is the rasterized SVG. Run texture.mjs only after editing that source.

```sh
d=review/anime/naruto/v2
pnpm build:packages
node "$d/source/texture.mjs"
python3 "$d/source/build.py"
node "$d/source/verify.mjs" "$d/evidence/khronos.json"
(cd styleguard && node bin.mjs validate "../$d/Naruto.glb" --motion --report "../$d/evidence")
pnpm test:e2e --config="$d/source/playwright.config.ts"
python3 "$d/source/audit.py"
```

## Posed garment follow-up

The current Creator preview evaluates the shared cloth pass after animation mixing. It keeps source meshes, posed contact geometry and render-only coverage separate. GLB-only viewers do not run these corrections. The candidate hash and original bind-space audit remain unchanged.

The [dressed motion sweep](evidence/after/motions.json) records 27 times per clip across all eleven clips, plus 82 times during draw, strike, guard, sheathing and return. Each sample covers jacket, trousers, sleeve patches, wraps and pouch. The initial values are in millimetres before the position correction but after weight transfer. Results are remeasured from the corrected vertices. The attack sheet shows the longer cycle. The still sheets remain reference views of the uncorrected export.

All 379 sampled poses passed the 1 mm penetration check at the tracked garment vertices and attachment planes. This measures local contact, not every triangle crossing or self-intersection. The separate StyleGuard physics scan still exceeds its 75,000 triangle budget. Manual review of extreme shapes, fast transitions and views between samples remains open.

To rerun the live Creator switch test and motion sweep, run the Playwright command above after building the packages. Then run the following from the repository root.

```sh
pnpm exec vitest run tests/unit/posed-clothing.test.ts
(cd styleguard && node_modules/.bin/vitest run tests/clearance.test.ts tests/motion.test.ts)
```
