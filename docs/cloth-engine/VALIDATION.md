# Reproduction and review

Use Node 24 and the locked workspace packages. The root test runner resolves source aliases while Creator builds against compiled workspace packages. Build first.

```sh
pnpm install --frozen-lockfile
pnpm build
node scripts/check-production.mjs
pnpm typecheck
pnpm exec tsc -p tsconfig.json
pnpm test
pnpm presets:check
pnpm exec playwright install chromium
pnpm test:e2e
UCE_REPORT=1 pnpm exec vitest run tests/unit/cloth-v2.test.ts
```

The last command writes [Alex](ALEX.md) and [Anya](ANYA.md) from the actual asset inputs. Timings and RSS vary. A full contact scan is performed on each first preset. All ten presets get routine measurements. A second sweep exercises all-zero, all-one, midpoint and two combined states seeded with 734. Tests also compare source and masked indices, rotate five joints independently, check opaque and debug material changes, perform synthetic edits and reject stale results. The production scanner rejects the panel identifiers. The browser test loads Anya in development, switches to clay, audits again, downloads the profile and exits. The existing three production tests remain in place.

Mathematical tests exercise cylinders, a tapered tube, an offset ellipse, disconnected parts, an inverted shell, a sphere, a curved tube, open and non-manifold surfaces, degeneracy and invalid indices. They check a known radius, area, contact sign, constrained paths and a renamed multipart fixture. Profile import requires matching the authoritative state and reproducing the calculation. This check guards against stale or edited local data. It cannot establish publication approval.

## Independent evidence

Inside StyleGuard, run the following commands separately. Preset and motion scans return nonzero on geometric findings.

```sh
npm run build
npm test
npm run test:browser -- --workers=1
npm run --silent audit:references
node --import tsx audit-presets.mjs
for id in female_petite female_slim female_athletic female_strong female_full_bodied
do
  node --import tsx audit-motion.mjs "$id"
done
```

The pinned reference audit uses the existing baseline files. The extended preset audit independently decodes the V2 GLBs and prints their SHA-256 values. Match those against the report before interpreting measurements. Keep the existing units, inverse binds and mesh roles separate. The StyleGuard modeled shell is separate from the measured skin. No protected input, mask, approval, signature, reviewer policy or tolerance was changed.

Both candidate skins had 62 joints, at most four influences, no raw skin errors and no degenerate triangles in the independent static scan. StyleGuard counted 63 and 108 invalid edges for Alex and Anya. That metric includes more than simple boundary edges. Its Slim Alex and Petite Anya self-contact counts were 294 and 199. UCE uses a different positional grid and excludes contacts sharing positions. Its counts are in the two reports. Keep the discrepancies visible until the pairs are reviewed.

Alex's V2 Academy shirt had 300 ACCESSOR_NON_CLAMPED errors. Raw shirt contact counts were 532, 538, 161, 318 and 717 in preset order. Trousers had 16 pairs each on Muscular and Heavy. Anatomical screening of the legs does not clear the trousers. Legacy scans also had incomplete coverage.

Anya had no static hair-to-top pairs on the tested V2 presets. Motion peaks below count triangle pairs across the ten clips, independent of visibility. All five motion audits exited with findings.

| Preset | Twins and tee | Twins and hoodie |
|---|---:|---:|
| Petite | 223 | 325 |
| Slim | 193 | 326 |
| Athletic | 182 | 321 |
| Strong | 175 | 329 |
| Full bodied | 125 | 363 |

Keep local previews separate from technical validation, independent review and publication. A shape edit invalidates the original evidence. Use the [maintainer workflow](../../styleguard/docs/MAINTAINER_WORKFLOW.md) for any future asset candidate. No automatic repair has been authorized by this analysis.

## Independent profile comparison

Run from the repository root after building. The optional local export directory must already exist.

```sh
profiles=$(mktemp -d)
UCE_PROFILES="$profiles" pnpm exec vitest run tests/unit/cloth-v2.test.ts
(cd styleguard && node --import tsx audit-cloth-profile.mjs "$profiles"/*.json)
```

For all ten unedited presets the standalone decoder matched the pinned candidate SHA-256, raw vertex and triangle counts, skin height and posed X span after reversing display scale. The tolerance is 0.01 mm in asset space. This comparison only checks those dimensions and trusts the declared display scale. The full profile round trip requires the authoritative snapshot. Neither check approves a private edit.

## Phase evaluation

Phase 0 covers both V2 bodies on the declared rest reference, including unmasked topology, structural edits, recovery and pose-independent revisions. Phase 1 supports local measurements, readiness, collision queries and reproducible exports for the regions listed in each body report. Tests include every Creator debug pose, including A, T, walking and running snapshots, garment removal and a live bent elbow. Browser coverage includes Mesh Sculpt through applied Anatomy View. Continuous clip contacts remain a separate wardrobe test.

Head and neck joins remain restricted. No source cage, GLB, existing signed evidence or collision threshold was changed. The BVH uses unsigned distances on both skins. Motion findings, ambiguous contours, fine hand landmarks and uncalibrated estimates remain review items. A local draft cannot authorize publication.

## Posed garments in Anime Models

Use `posedClothing(root)` for humanoid skinned outfits with a common bind space in metres. Identify one render skin with `morphoraSlot: body` and garments with `upperClothing` or `lowerClothing` on the mesh or an ancestor. Register attached meshes with `clothParentSlot` naming a unique garment slot. Wraps and pouches default to the lower garment, sleeve patches to the upper one. Recreate the binding when replacing a mesh. Call `update()` after animation and morph changes, then `dispose()` before detaching the outfit. Never persist the temporary render mask as editable geometry.

For a new character, run AniGuard on its complete clip list. Sample boundaries, intermediate poses and the extremes of procedural actions. Record an explicit list of expected layers. Call `measure()` after the correction and check its returned rows with `checkClearance`. Store the GLB digest, sample times, layer counts, singular transforms and residual depths with the contact sheets. Run StyleGuard's `validateClearance` on this evidence with the independently expected motion and layer lists. Do not infer a pass from a skipped simulation. The samples cover bound skin and local attachment faces. Cloth against itself, distant unrelated limbs, hair and continuous contact between samples still require separate review.
