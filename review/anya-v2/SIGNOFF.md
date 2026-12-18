# Anya V2: sign-off packet

Prepared for the StyleGuard maintainer review ([MAINTAINER_WORKFLOW](../../styleguard/docs/MAINTAINER_WORKFLOW.md)).
**Status: not signable.** Every asset fails at least one technical error, and the workflow says to never sign a technical failure.
Nothing in this packet is an approval. Only an authorized reviewer can sign, on the signing machine, with their own key.

## Candidate

| | |
|:--|:--|
| Source commit | `299a2b818c878bee5fe4351743a3db8b723288f8` (branch `review/v2-signoff`) |
| Validator | StyleGuard 0.7.0, standard 1.0.0, profile `morphora_anime_v1` 1.0.0 |
| Command | `node bin.mjs render <asset.glb> --motion --report <dir>` (the check that `npm run library -- prepare` runs first) |
| Full output | [`signoff/`](signoff/), one text report per asset |

| Asset | File | SHA-256 | Verdict | Pass | Fail | Review | Skipped |
|:--|:--|:--|:--|--:|--:|--:|--:|
| `body_female_anya_v2` 2.0.0 | `assets/bodies/female/female_base_v2.glb` | `613d4f53…e437` | Changes required | 31 | 7 | 32 | 10 |
| `anya_low_twins` 1.0.0 | `assets/hair/anya_low_twins.glb` | `b9e18d64…9718` | Changes required | 55 | 16 | 24 | 5 |
| `anya_crew_tee_v2` 2.0.0 | `assets/clothing/female/crew_tee.glb` | `e140ee62…b8c2` | Changes required | 53 | 17 | 36 | 20 |
| `anya_hoodie_v2` 2.0.0 | `assets/clothing/female/hoodie.glb` | `0958d912…3517` | Changes required | 49 | 21 | 36 | 20 |
| `anya_shorts_v2` 2.0.0 | `assets/clothing/female/shorts.glb` | `f2cda027…f3f1` | Changes required | 54 | 16 | 16 | 10 |

The full hashes are on the third line of each report.

## Blockers, in the order to fix them

### 1. StyleGuard has no V2 reference body (every asset, error)
`compatibility.bind` fails on all five presets for all five assets: every bone's rest matrix and inverse bind differ from the reference.
The pinned reference catalog (`styleguard/reference-assets/base-bodies/catalog.json`) still describes the V1 Anya body.
The V2 validation report ([VALIDATION_REPORT.md §4](VALIDATION_REPORT.md)) passed only because it bound `female_base_v2.glb` as an *in-memory* reference.

**Needed:** a maintainer adds the V2 female body to the reference catalog as a new reference revision, keeping the V1 records for existing saves.
This changes the standard, so it needs its own review. Then everything below must be rerun.

### 2. Zero-weight joint indices (body, tee, hoodie, shorts; warning)
The Khronos validator reports `ACCESSOR_JOINTS_USED_ZERO_WEIGHT` on 299–300 accessors per file. The report caps at 300, so there may be more.
The V2 report records 0 Khronos warnings, so it was probably produced with different settings (a hypothesis).
**Needed:** re-export, setting the joint index to 0 wherever its weight is 0. The body and hoodie also each carry one unused object (`UNUSED_OBJECT`) to remove.

### 3. Body: hair material in the body file (error)
`material.profile` fails for `mat_hair_anya` against the `skin` profile.
**Needed:** move the hair into its own asset, or declare the body sidecar's `materialProfile` as `mixed`, if the standard allows that for bodies. This is the author's choice.

### 4. Fit findings (warnings: a maintainer may accept a warning, but should see each one)

| Asset | Finding | Petite | Slim | Athletic | Strong | Full |
|:--|:--|--:|--:|--:|--:|--:|
| Twin tails | Hair inside the head, max depth (mm) | 20.5 | 20.5 | 20.5 | 20.5 | 20.5 |
| Twin tails | Triangles touching scalp/neck skin | 964 | 964 | 964 | 964 | 964 |
| Twin tails | Plain PBR, not toon shading | all presets |||||
| Crew tee | Openings outside limb skin | 2 | 2 | 2 | 2 | 2 |
| Crew tee | Triangles touching skin (neck) | – | – | 12 | 18 | 15 |
| Crew tee | Self-intersecting triangles | – | – | 3 | 14 | 12 |
| Hoodie | Openings outside limb skin | 3 | 3 | 3 | 3 | 3 |
| Hoodie | Triangles touching skin | 72 | 34 | 10 | 8 | 26 |
| Hoodie | Self-intersecting triangles | 276 | 277 | 277 | 277 | 277 |
| Shorts | Hip joint to fabric gap (mm) | 70.6 | 72.3 | 74.0 | 75.7 | 79.3 |
| Shorts | Triangles touching skin | 4 | 5 | 15 | 27 | 29 |

These are measured against the V1 reference (blocker 1), so they must be measured again once the V2 reference exists.
The hoodie's ~277 self-intersections and the hair's 20 mm head intrusion are the ones most likely to show on screen.

### 5. Manual checks (`REVIEW_REQUIRED`)
These need a person to collect the evidence:
- Body: blink (lash attachment, outline, blending, export) and hair motion (root stability, wind, inertia, collisions, frame-rate independence, performance).
- Twin tails: the same hair-motion set.
- Garments: the motion and fabric checks listed in each report.

Every asset skips `export.integrity` ("No portable descriptor").

### 6. Submission sidecars (drafts)
`prepare` reads a JSON sidecar next to each GLB, and V2 had none.
The five sidecars on this branch are drafted from `assets/registry.json`: id, name, presets, morphs, MIT licence and source.
The contributor is entered as "Mahi (Arxana04)".
**Needed:** the author confirms each sidecar's contributor, licence and source, and the material choice in blocker 3, before any review starts. The workflow forbids reviewing a submission whose provenance is unclear.

## Sign-off procedure, once the blockers are fixed

On a trusted checkout of the corrected commit, from `styleguard/`:

```sh
npm ci && npm run build
COMMIT=$(git -C .. rev-parse HEAD)
for FILE in assets/bodies/female/female_base_v2.glb assets/hair/anya_low_twins.glb \
            assets/clothing/female/crew_tee.glb assets/clothing/female/hoodie.glb assets/clothing/female/shorts.glb; do
  npm run library -- prepare --repo .. --commit "$COMMIT" --file "$FILE" --dir "reports/$(basename "$FILE" .glb)-$COMMIT"
done
```

Each `prepare` prints a review digest.
1. Review the model, sidecar, all 12 renders, the motion samples and any exceptions in each `report.json`.
2. Record the decision in the review log.
3. The authorized reviewer signs, on the signing machine:

```sh
npm run library -- approve --dir "$REVIEW" --commit "$COMMIT" --digest "$DIGEST" --reviewer "$REVIEWER" --key "$KEY"
```

4. The publisher runs `publish` and `verify` against the policy and registry it controls (see [RELEASE.md](../../styleguard/docs/RELEASE.md)).
5. The signed entries then replace `temporary_dev` in the publication inventory, and the next push to `main` deploys V2 to the website.
