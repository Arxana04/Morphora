# Alex v2 upper wardrobe · fit revision 1

**Wardrobe update** — Creator now uses the original v2 academy vest and thumbnail. The academy results and images below document the archived revision. They do not apply to the restored vest.

Local Creator preview only. The published v1 wardrobe, the original [v2 meshes](../creator-dev), Alex's body and motion clips are preserved. The preview uses stable 2.0.0 slot IDs with versioned GLB paths. The five tops use the original mesh patterns, including the academy knit trim, tie and shirt. The separate academy layer study in `layers` and the earlier plaid export in `archive` are outside the active wardrobe.

[Before and after](views/comparison.png) shows the original row above the fitted row. [Review data](review.json) includes source and output hashes, before and after measurements, preset coverage and contact counts. [Landmarks](landmarks.json) use millimetres.

| Top | Shoulder span in mm | Hem below trouser band in mm | Six views | Inspection | Turntable and motion |
|---|---:|---:|---|---|---|
| Crew tee | 458.41 → 447.73 | 32.13 → 71.33 | [Alone](views/crew_tee-standalone.png) · [Worn](views/crew_tee-worn.png) | [Details](views/crew_tee-details.png) · [Shading and weights](views/crew_tee-inspection.png) | [Video](views/crew_tee.mp4) |
| Academy vest | 463.96 → 456.31 | 43.45 → 45.33 | [Alone](views/academy_shirt-standalone.png) · [Worn](views/academy_shirt-worn.png) | [Details](views/academy_shirt-details.png) · [Shading and weights](views/academy_shirt-inspection.png) | [Video](views/academy_shirt.mp4) |
| Plaid overshirt | 487.01 → 455.82 | 87.15 → 147.79 | [Alone](views/charcoal-standalone.png) · [Worn](views/charcoal-worn.png) | [Details](views/charcoal-details.png) · [Shading and weights](views/charcoal-inspection.png) | [Video](views/charcoal.mp4) |
| Gakuran | 474.51 → 457.52 | 226.8 → 164.79 | [Alone](views/gakuran-standalone.png) · [Worn](views/gakuran-worn.png) | [Details](views/gakuran-details.png) · [Shading and weights](views/gakuran-inspection.png) | [Video](views/gakuran.mp4) |
| Hoodie | 489.24 → 459.41 | 92.96 → 122.56 | [Alone](views/hoodie-standalone.png) · [Worn](views/hoodie-worn.png) | [Details](views/hoodie-details.png) · [Shading and weights](views/hoodie-inspection.png) | [Video](views/hoodie.mp4) |

## Verification

The [motion sweep](after.json) found zero top intersections with Alex, shorts or trousers in 1,373 sampled garment and pose combinations. [The baseline](before.json) uses the same frame schedule. Both short-sleeved outfits support five male presets. The other three tops support lean Alex. Each supported pair covers rest, 16 samples each of idle, walk, run, sprint and jump, plus four steps each of arm raise, elbow bend, crouch, twist and combat stance. Lean Alex also tests six individual shape controls at half and full strength.

The checker evaluates skinned, morphed triangles against each underlying mesh independently. It does not guarantee every instant between samples, every slider combination or internal fabric self-contact. The revised trouser rise follows the shorts' lateral grading without changing the neutral silhouette. The shorts serve as the unchanged fit reference. Armhole, elbow and hip corrections follow joint rotations. No dynamic cloth simulation was added.

Creator switched through all five tops and back to the tee, confirming one active top and matching the served bytes for all six revised GLBs. [Browser timings](views/performance.json) include render and JPEG readback at 480 × 480. The videos are encoded at 24 fps. Scene draw counts include Alex and outlines.

## Measurement notes

The anatomical shoulder span is 439.37 mm across the sampled cap region. Shoulder span uses the maximum lateral extent within that band. Crown clearance uses a vertical section at the acromion. Side clearance uses the outer edge 34 mm below the shoulder joint. Cap volume is a convex hull estimate in millilitres. Arm, chest and waist clearances are front section differences. Length runs from neck base to the lowest torso hem. World hem range includes whole-body movement. The NPZ files retain vertex changes from alignment through tailoring, collision projection, smoothing, waistband and trim adjustments. The 19 mm projection bound applies to collision correction, separate from intentional length changes.

[Hoodie stages](views/hoodie-stages.png) and [measurements](stages/measurements.json) show how successive passes accumulated shoulder volume. Side clearance increased from 0.87 mm after alignment to 13.93 mm after sleeve expansion, 17.84 mm after collision correction and 24.58 mm after the final allowance. The revised fit measures 11.20 mm. The standalone source has a different bind space.

The inspection sheets show unlit, neutral, normals, cel shading, outline, composite, wireframe and skin weights. Red indicates arm influence, green thigh influence and blue remaining influence. The detail sheets show shoulder, raised armhole, sleeve and hem.

## Release status

Art review remains open. The academy outfit preserves its detailed 28,512-triangle pattern, above the 6,000-triangle clothing budget. It needs a lower-complexity mesh and renewed fit tests before publication. No prior approval carries over.

## Reproduce from the repository root

Use the built workspace packages and the project's Alex Python and Chromium environments.

```sh
python3 scripts/alex/upper_fit.py
python3 scripts/alex/hoodie.py --stages
node scripts/alex/upper-check.mjs --before
node scripts/alex/upper-check.mjs
node scripts/alex/upper-render.mjs --video
node scripts/alex/upper-creator.mjs
node styleguard/packages/garment-fitting/upper-review.mjs
```
