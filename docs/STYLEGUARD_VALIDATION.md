# StyleGuard validation repair · 17 December 2026

**Draft PR #1 into develop. Hold for review.** All three original test failures are fixed. Neither V2 subject is approved. The extended geometry audits still return nonzero. Motion and legacy geometry findings below prevent a blanket fit or publication claim.

## Verification

Baseline was taken at `b740491` before editing. Final checks used an isolated export of `94288cd` with every tracked file compared against Git. Concurrent local Mesh Sculpt work and existing untracked review files were excluded. Node 24.20, pnpm 12.29, npm and Chromium on macOS were used. Both frozen installs succeeded. The optional local vision models were available for the browser run.

| Check | Before | After |
| --- | --- | --- |
| pnpm typecheck | Passed | Passed |
| pnpm build | Passed | Passed |
| pnpm test | 33/34 | 38/38 |
| Anatomy View geometry unit suite | 8/8 | 8/8 plus a new rendering test |
| pnpm presets:check | Absent | Passed, including independent byte comparisons in root tests |
| node scripts/check-production.mjs | Absent | Passed for creator and playground |
| pnpm test:e2e | Not run at baseline | 3/3 |
| StyleGuard npm run build | Passed | Passed |
| StyleGuard npm test | 57/59 | 64/64 |
| StyleGuard npm run test:browser -- --workers=1 | First extended run 2/4 | 4/4, including local vision and signed registry |
| StyleGuard npm run release:pack -- --smoke | Not run at baseline | Passed isolated install, build and 12 renders |

## Three causes and changes

1. **Preset contract.** `tests/unit/styleguard-contract.test.ts` expected the runtime shapes. The standalone snapshot contained six values per female shape. Commit `579754b` added the following five channels before Anatomy View. The V2 GLB, authored deltas, registry and Slim defaults confirm the design. Entries in the table were absent from every previous female catalog row. All six earlier values and all male presets remain unchanged.

| ID | shoulderSlope | torsoDepth | chestContour | waistDefinition | neckThickness |
| --- | ---: | ---: | ---: | ---: | ---: |
| female_petite | 0.32 | 0.22 | 0.25 | 0.3 | 0.4 |
| female_slim | 0.3 | 0.35 | 0.35 | 0.35 | 0.4 |
| female_athletic | 0.18 | 0.45 | 0.35 | 0.38 | 0.4 |
| female_strong | 0.12 | 0.56 | 0.4 | 0.3 | 0.4 |
| female_full_bodied | 0.36 | 0.65 | 0.52 | 0.2 | 0.4 |

`packages/shared-types/src/index.ts` declares revision support, slot channels and shoulder offsets. `scripts/presets.mjs` builds schema 2 from those definitions and registry restrictions with fixed legacy reference digests. Use `pnpm presets:generate` only to propose a diff, then `pnpm presets:check` for read-only verification. Review the candidate independently. A catalog change affects the policy fingerprint. It grants no approval. The standalone package consumes the committed JSON without loading creator code. The normal reference loader still uses pinned V1 bodies.

The assembler preserves customized migration values, reports inactive channels and applies absolute shoulder offsets. V1 bodies realize six channels, Alex V2 adds optional neck thickness at zero when absent, Anya V2 has eleven. Stored weights are neutral at zero with slider range 0–1. Anya tops have all eleven channels, shorts have eight and twins consume four. Arm raise correctives are separate. The inspector and motion preview now use the same skeletal offsets, including the local 10 mm width and −8 mm slope coefficients. The fitting audit lists inactive fields explicitly.

2. **Alex face integrity.** `styleguard/tests/alex-face.test.ts` detected a change to `apps/creator/src/runtime/anime.ts`. The recovered file with the earlier fingerprint used shader-driven hair sway. The integrated version in `2f4c71e` removed it, followed the live hair geometry with the outline hull, and added developer suppression. The latter change accompanied Anatomy View. The motion refactor is independent of the toggle. `Viewport3D.tsx` now supplies a single outline visibility decision with a development guard. `AnatomyController.tsx` restores playback speed, camera control settings and visibility and re-applies the override on character replacement. The creator lighting and portrait shader formulas are unchanged.

Using the same face pipeline on the recovered shader and current code, the comparison sheet was byte-identical. Other sheets differed, with mean absolute channel differences below 1 on a 0–255 scale. The facial brightness checks, jaw metrics, central outline intrusion (zero in six probes), 14 camera and model angles, nine lights and five clips passed. Inspection included [orbit](../review/alex-v2/creator-dev/face-review/pending/orbit.png), [portrait and medium](../review/alex-v2/creator-dev/face-review/pending/zoom.png) and [full body](../review/alex-v2/creator-dev/face-review/pending/body.png). The regression test exercises materials, shaders, visibility, bone restoration, clipping and repeated characters. A full interactive developer-session camera and playback round trip was not independently repeated here.

3. **Anya evidence drift.** `styleguard/tests/anime-v2.test.ts` found seven changed inputs. Five GLB changes predate Anatomy View. The later integration also replaced the separate tail spring with the shared solver. The previous evidence was stale when committed in `b740491`. Each previous protected input was recovered by SHA-256 from Git objects. The five models retain the earlier images, materials, UV streams and indices. Earlier body and outfit work changed positions, normals, weights, shoulder pivots and shape deltas. The body and tops gained four shape deltas plus two elevation correctives, shorts gained waist definition and hair gained torso depth and chest contour. Neck thickness was already in the V2 mesh.

`scripts/anya/fit_twins.py` applies a local fraction of the authored clearance field to the hanging locks and lowers the high rolled hood rim with a smooth falloff. It adjusts normals and aligns the unused head chain on all three garments with the body. The 22 mm pivot discrepancy affected Head, Hair, both eyes and Jaw. The script checks that those joints carry no garment weights. No body edits, global garment scale, contact exclusions, visibility masks or threshold changes were used. `hair.ts` clears turn correctives on reset. `twinTailMotion.ts` supports seeded preview wind for repeatable captures.

## Integrity and review

The following SHA-256 values bind earlier pending evidence, baseline files and the new candidate. They are not approvals.

| Protected input | Earlier manifest | Baseline | Candidate |
| --- | --- | --- | --- |
| `assets/bodies/female/female_base_v2.glb` | `c0583512e9c1f78ca1a4f9c1a162890f5702d961c6f176716afe5337b1e8446c` | `613d4f533fd4c18f510ae250b520b3d9d9c371060a3ddf4bb02b3a7966c0e437` | `613d4f533fd4c18f510ae250b520b3d9d9c371060a3ddf4bb02b3a7966c0e437` |
| `assets/hair/anya_low_twins.glb` | `be29caa2a446f3efb686e83a2f74de08e7c7765af51881f4acc287170c6b98dd` | `5161907430809dd0838281f5c3ead2381c0035766b5964fb964e9b8b984b3dea` | `b9e18d64cad9405f0d644073f3817af37b265af3c206792c9a1fe0e188ae9718` |
| `assets/clothing/female/crew_tee.glb` | `97a2ecbc3cad3610e9feec177c11a1cbecd7fc290bfaf83cd631739ffd1c8abd` | `0c6e0cc640dbda3b8ca860d1b08d0d9953dc7d7323b36405d1f46126de4925b3` | `e140ee62ccccedd60bd7b68e7e00f2071481bb8558bdbeabdfc75e368509c8b2` |
| `assets/clothing/female/shorts.glb` | `6f62983640994fea45b72fbe809dadd704164327bb1f7acd16abdd9898a61cf5` | `5332a0736529591bc9595aeefb99a06971ee6acd423698f5c152721797119da2` | `f2cda027ba3a93d814435513fd149f6ec5334feeabeabd4d3356a5a26ddbf3f1` |
| `assets/clothing/female/hoodie.glb` | `58e1006d9f5248134798c80b7a6609d4df8f0a3b9fe1a01534c6d970f52016e3` | `9743d121393ccf2739c531e5e2c540675348a79ff52d6b76e43dc37a76954676` | `0958d912f348c1a9064ad767b8e3f0bf806156dde735ac8f59c5922e3eeb3517` |
| `apps/creator/src/runtime/anime.ts` | `a00fb684ec030be3819a74df9a892886e8212959117acfb025166aa0fae58fd1` | `50958b62c8c01039e47c8bf1175b7175da678aa39374ca299bf0b17a0bc5b47e` | `45ec356b95ece975251532b538cf3b3fbba6e44c09ff88f6a0c9360c10a2f87c` |
| `apps/creator/src/runtime/twinTailMotion.ts` | `4ef6007305c39737d86553855a629a31b2ec64f5222ce1a925eadb3ee09770cd` | `97dcd685fe7a5ff274b0e903abd1a3c64a7bc103ce460a0d3a682a54d47a9201` | `e9854a6f64c853252c854d5f71d535b578c55b2b36fd2458116abe182524e927` |

The shared shader entry applies to both subjects. [Alex checks](../review/alex-v2/creator-dev/face-review/checks.json) and [Anya review](../review/anya-anime-v2/review.json) include the generated file digests. Evidence was created with `node scripts/alex/face-check.mjs` and `node scripts/anya/anime-review.mjs` after the build and committed separately in `f25a4f8`. Alex's files use a pending directory so earlier untracked images are preserved. Anya includes 165 frames, [six views](../review/anya-anime-v2/comparison.png), [portrait](../review/anya-anime-v2/portrait.png), [wardrobe](../review/anya-anime-v2/wardrobe.png), [presets](../review/anya-anime-v2/presets.png), [clay and wireframe](../review/anya-anime-v2/geometry.png) and [skeleton](../review/anya-anime-v2/skeleton.png).

Both manifests are **review_required**. No independent decision or authorized signature was available. The existing approval code accepts the V1 profile only and V2 does not inherit approvals. No reviewer key, signing code, privileged workflow, original test assertion or validation threshold changed. The new checks reject missing inputs, byte substitution, stale digests, altered signatures, unsupported revisions, duplicate, unknown, missing and invalid weights. Runtime tests cover saved migration, repeated slider application, garment replacement, hair reset and restoration. The earlier browser failures were caused by the synthetic VRM strand lacking the now-required profile and flexibility attribute. Its generator now authors eight root and eight tip vertices. Negative tests remove each input in memory. The deliberate deep hair intersection remains tested.

## Mesh audit and remaining defects

Run `node --import tsx audit-presets.mjs` in StyleGuard. It evaluates 21 exported files, two body revisions per gender, neutral and every saved preset, with raw triangles and no body masks. The audit **exits nonzero** on findings, including incomplete scans. Unsupported outfit combinations are identified even when measured for diagnostics.

- Anya V2 has 62 joints, matching binds, normalized weights, finite transformed positions and full sampled shoulder, torso, pelvis and foot coverage. The five files had no Khronos errors or degenerate triangles. Zero-weight joint slots and unused objects produced warnings. The plain tee and shorts have no UV0 or texture maps. The body's facial atlas and other embedded imagery were preserved.
- Unmasked static contacts between twins and tee fell from 212 neutral and 87/66/42/34/28 in preset order to zero in all six cases. Hair with the fitted hood, skin with each garment, and both tops with shorts also had zero pairs. These counts apply to the tested rest shapes only.
- Tee openings correspond to neck, hem and both cuffs. Shorts have waist and leg openings. Body skin has four components, 108 flagged directed edges near the head and neck, and 199 self-contact pairs. On Slim the skin contacts span heights 1287–1326 mm. Hair has 64 skin pairs at 1292–1458 mm. The hoodie and layered locks also have internal overlaps (355 and 7990 raw pairs on Slim). These include separate surfaces. They require visual triage before certification. No openings were sealed automatically.
- Legacy bodies lack complete rendered torso coverage and their self-contact scans reached the query budget. Both Alex academy shirts produced ACCESSOR_NON_CLAMPED errors. Alex V2 showed raw academy contacts across all presets and 16 trouser pairs on Muscular and Heavy. Charcoal, gakuran and hoodie are restricted to Lean. Legacy and unrelated Alex assets were preserved.

For motion, run `node --import tsx audit-motion.mjs female_slim` in StyleGuard and repeat for each ID above. All five runs **exit nonzero**. These are offline sampled geometry diagnostics using StyleGuard clips, arm correctives, a fixed wind vector and the shared hair solver. Each run covers ten clips and both tops (210 sampled outfit poses). The upright constant-wind response matched exactly at 30, 60 and 120 FPS after a second. Tilted gravity, damping, reset and finite-coordinate checks passed. The table shows maxima over the sampled clips. Peaks in different columns can occur at different frames. Counts are triangle pairs, not penetration depth or proof of visibility.

| Preset | Top | Hair/top | Skin/top | Skin/shorts | Top/shorts | Hair/skin |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| female_petite | AnyaCrewTee | 223 | 363 | 340 | 0 | 276 |
| female_petite | AnyaBasicHoodie | 325 | 716 | 340 | 187 | 713 |
| female_slim | AnyaCrewTee | 193 | 365 | 353 | 0 | 288 |
| female_slim | AnyaBasicHoodie | 326 | 722 | 353 | 182 | 713 |
| female_athletic | AnyaCrewTee | 182 | 378 | 352 | 0 | 292 |
| female_athletic | AnyaBasicHoodie | 321 | 726 | 352 | 182 | 719 |
| female_strong | AnyaCrewTee | 175 | 378 | 327 | 6 | 291 |
| female_strong | AnyaBasicHoodie | 329 | 749 | 327 | 189 | 723 |
| female_full_bodied | AnyaCrewTee | 125 | 386 | 292 | 10 | 308 |
| female_full_bodied | AnyaBasicHoodie | 363 | 774 | 292 | 198 | 725 |

On Slim the tee had zero hair pairs in idle, running and sprinting, four walking and 193 in jump. Hood and body contacts also recur in motion. The audits do not certify deformation or establish that every intersection is intentional. The remaining contacts need pose-specific fitting and independent review before merge.

## CI and delivery

The unprivileged workspace workflow uses frozen installs, read-only permissions, separate preset and StyleGuard jobs, production exclusion checks and browser suites with local vision setup. It does not regenerate review evidence. Existing trusted collection and publication workflows remain intact. The release smoke check validates a local source archive only. No production asset was published.
