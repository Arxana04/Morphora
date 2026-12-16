# Relaxed charcoal trousers

Local development preview for Alex. This garment has not been signed off for publication. The standalone [GLB](trousers.glb) is also the wearable. It contains no character, footwear, animation or separate shirt. The creator rebinds its skin to the selected Alex skeleton, applies the selected proportions and six body morphs, and hides only the original shorts mesh while equipped. The older Anya base and the newer modular Anya rig are outside the tested fit.

## Design and construction

The supplied six-angle design was interpreted as midweight, matte woven twill. The front and back share a curved saddle and separate inseams. The raised fly, seven loops, single front button, slanted pocket edges and rear buttoned welts are modeled details. Pockets and fly do not open. The turned hems have different compression folds on each side. The ankle break was fitted to bare feet. No sandals or other shoe combinations have been certified.

The editable generator is [scripts/trousers.mjs](../../scripts/trousers.mjs). Original garment geometry and vertex colors use the supplied design. The 62-joint rig is based on [Arxana04 character-library](https://github.com/Arxana04/character-library) under MIT. The one double-sided material uses no bitmap textures. The garment has 2,334 vertices, 4,530 triangles, one draw per pass, and eight position morphs (224,064 bytes of uncompressed float data). The runtime uses skinning and two angle-driven bend correctives. No live cloth solver or gravity simulation is active. Export retains the shapes, but the JavaScript that drives their weights belongs to the creator.

## Evidence

[Standalone](standalone.png) · [Worn](worn.png) · [Close views](fitViews.png) · [Details](details.png) · [Motion](motion.png) · [Sitting and stride](flexion.png) · [Shirt combinations](layers.png) · [Presets](presets.png) · [Reimport](roundtrip.png)

| Alex preset | Garment waist / seat in mm, before global scaling | Creator samples with skin or tee contact out of 151 |
|---|---|---|
| Slim | 659 / 845 | 22 |
| Lean | 659 / 845 | 21 |
| Athletic | 705 / 897 | 26 |
| Muscular | 771 / 959 | 30 |
| Heavy | 915 / 1055 | 34 |

[Creator test data](fit.json) records joint positions, section circumferences, sampled poses and detected intersections. All five rest and idle checks were clear against the available skin and crew tee. The upper thigh and pelvis skin is missing. Actual ease against those surfaces cannot be determined. Contact remains possible during running, sprinting, jumping, sitting, long strides, crouches, slider extremes and walking on the two largest presets. The other shirts were visually inspected on Lean. The [export check](export.json) loads the creator export into a separate scene and verifies skin, morphs, vertex colors, triangle count and absence of hidden shorts.

[StyleGuard report](reports/trousers.glb-6bc8784b7e0c/report.txt) records a technical pass with review required. The three garment openings, available rest skin, hem height and knee/calf radial checks passed. Lean knee clearance across eight probes was 14.6–41.1 mm and the lowest hem was 40.4 mm above the floor. Hip distance warnings remain on Athletic, Muscular and Heavy. StyleGuard sampled 525 frames without the creator's corrective driver. It flagged 90 skin-contact frames, 229 stretch frames and 179 collapse frames. Self-contact was reported in all frames, including overlapping trim at the pelvis. These measurements overlap. They do not establish cloth realism or artistic approval.

## Reproduce

Build the workspace packages and run the creator. Set CREATOR_URL to its local URL and CHARACTER_LIBRARY_DIR to the directory containing Alex/exports/InPlace.glb. Run from the project root.

```sh
node scripts/trousers.mjs
node scripts/render-trousers.mjs review/trousers/standalone.png
node scripts/check-trousers.mjs
node scripts/validate-trousers.mjs
node scripts/test-trouser-picker.mjs
cd styleguard
node bin.mjs validate ../review/trousers/trousers.glb --metadata ../review/trousers/trousers.json --category lower-clothing --motion --report ../review/trousers/reports
node bin.mjs render ../review/trousers/trousers.glb --metadata ../review/trousers/trousers.json --reference male_lean --views six --motion --report ../review/trousers/reports
```
