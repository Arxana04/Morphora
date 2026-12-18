# Anya V2: sign-off packet

Prepared for the StyleGuard maintainer review ([MAINTAINER_WORKFLOW](../../styleguard/docs/MAINTAINER_WORKFLOW.md)).
**Status: technically ready for review.** All five assets now return `PASS_TECHNICAL` with no technical errors.
What remains is the reviewer's decision on the warnings below, the manual checks, and the signature itself.
Nothing here is an approval.

Until it is signed, the website serves V2 as a labelled preview through the hash-pinned preview channel (`styleguard/standards/preview-inventory.json`), beside the signed legacy channel.

## Candidate

| | |
|:--|:--|
| Validator | StyleGuard 0.7.0, standard 1.0.0, profile `morphora_anime_v1` 1.0.0 |
| Reference | `female` revision 2.0.0 → `bodies/female/female_base_v2.glb` (new in the catalog; V1 stays the default for V1 assets) |
| Command | `node bin.mjs render <asset.glb> --motion --report <dir>` |
| Full output | [`signoff/`](signoff/), one text report per asset |

| Asset | SHA-256 | Outcome | Pass | Warnings | Review |
|:--|:--|:--|--:|--:|--:|
| `body_female_anya_v2` 2.0.0 | `da2d5ab4…b1e9` | Pass technical / review required | 44 | 51 | 28 |
| `anya_low_twins` 1.0.0 | `b9e18d64…9718` | Pass technical / review required | 67 | 56 | 25 |
| `anya_crew_tee_v2` 2.0.0 | `411eff66…2d1c` | Pass technical / review required | 76 | 50 | 32 |
| `anya_hoodie_v2` 2.0.0 | `9b32e94a…de42` | Pass technical / review required | 71 | 60 | 27 |
| `anya_shorts_v2` 2.0.0 | `1eb9b7fd…a09b` | Pass technical / review required | 71 | 50 | 17 |

## What was fixed

1. **V2 reference body.** The StyleGuard catalog now pins a reference body per body revision. The source is `scripts/presets.mjs`, which generates `catalog.json`.
   Sidecars declare `bodyRevision: "2.0.0"`. The compatibility, motion, renderer, CLI, dashboard and eligibility checks load the matching reference.
   Every `compatibility.bind` error is gone. The 20 mm hair-in-head finding is gone too: it only came from measuring V2 hair against the V1 head.
2. **Zero-weight joints.** Joint indices whose weight is 0 are now set to 0, directly in each file's binary data. No other bytes changed.
   That covered 908 in the body, 530 in the tee, 1970 in the hoodie and 388 in the shorts. Khronos now reports 0 errors and 0 warnings for every file.
3. **Body materials.** The body sidecar declares `mixed`: `mat_body_skin` is checked as skin and `mat_hair_anya` as hair. `material.profile` passes.
4. **Evidence.** `review/anya-anime-v2` was regenerated with `scripts/anya/anime-review.mjs` from these exact files. All still renders are byte-identical; only `review.json` and `motion.mp4` changed.

## For the reviewer to decide (warnings)

- **Motion clipping** (`physics.clip`, about 45–50 per asset): the motion check now runs for the first time, because the bind no longer fails. Review the flagged frames in each `report.json`.
- **Hair:** touches scalp and neck skin on every preset; uses plain PBR instead of toon shading.
- **Tee and hoodie:** openings outside limb skin. The hoodie also has self-intersecting triangles on every preset.
- **Shorts:** hip joint to fabric gap of about 70–80 mm.

## Still needed before signing

- **Manual evidence** (`REVIEW_REQUIRED`): blink and hair motion on the body and hair, plus the garment motion and fabric checks.
- **`export.integrity`** is skipped ("No portable descriptor") on every asset.
- **Sidecars:** the author confirms each one's contributor, licence and source. The original twin-tail check read the hair from a file on the author's own computer, so confirm the committed hair is the intended source.

## Sign-off procedure

From `styleguard/`, on a trusted checkout of the commit to sign:

```sh
npm ci && npm run build
COMMIT=$(git -C .. rev-parse HEAD)
for FILE in assets/bodies/female/female_base_v2.glb assets/hair/anya_low_twins.glb \
            assets/clothing/female/crew_tee.glb assets/clothing/female/hoodie.glb assets/clothing/female/shorts.glb; do
  npm run library -- prepare --repo .. --commit "$COMMIT" --file "$FILE" --dir "reports/$(basename "$FILE" .glb)-$COMMIT"
done
```

Review each printed digest, then sign with your own reviewer key:

```sh
npm run library -- approve --dir "$REVIEW" --commit "$COMMIT" --digest "$DIGEST" --reviewer "$REVIEWER" --key "$KEY"
```

`publish` and `verify` follow, against your policy and registry (see [RELEASE.md](../../styleguard/docs/RELEASE.md)).
