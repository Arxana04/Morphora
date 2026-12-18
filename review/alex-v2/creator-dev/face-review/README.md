# Alex V2 facial correction · StyleGuard review

**Visual review required.** This local Alex revision uses the Morphora anime V2 profile and the alex-jaw-2.1 portrait. There is no production promotion or inherited visual approval.

[Front, three-quarter and profile](comparison.png) · [360° comparison](turntable.mp4) · [Camera orbit](orbit.png) · [Model turn](model.png) · [Nine light setups](lights.png) · [Neutral, normals and isolated shading](diagnostics.png) · [Hull isolation](isolation.png) · [Lighting comparison](shader.png) · [Distance and resolution](zoom.png) · [Poses](poses.png)

## What changed

The old rendered face showed two distinct problems.

- The old shaping pass narrowed the lower cheeks by as much as 8.5% and pulled the tip down. The narrowing affected 598 portrait vertices by over 0.01 mm in X. The new pass releases 88% of that contraction at the lateral jaw and tapers off toward the cheek and lips. It lifts the centre of the chin by up to 1.65 mm. Four very thin triangles initially changed orientation too sharply. Interpolating the displacement along their longest edges keeps the underside continuous. The final mesh moves 593 vertices by at most 3.39 mm. No vertex at or above 1412 mm moved.
- The diagonal mark beside the nose and streak near the mouth disappeared when the original inverted hull was hidden with all lights and shader marks unchanged. Expanding thin triangles in screen space can expose back faces on the visible cheek. The new hull rejects front-facing portrait fragments, narrows facial ink and biases it 0.7 mm away from the eye. In a 400 × 400 front render, the number of lower-face pixels darkened by more than 32 red levels by the hull fell from 43 to zero. The silhouette is still drawn. The same test at three camera distances and two pixel ratios found no central intrusions on the revised asset. There was no evidence of a second coplanar face or competing depth surfaces.

Local patches remained in the original without ink. The global 42/58 source-to-recalculated normal blend emphasized small triangles on the lips and nose. The old shader also pushed a wavy forehead band and an eye mask through the cel thresholds, added an extra nose line and allowed view-dependent skin gloss. Three supplies both the skinned normal and directional light in view space. Their dot product was already consistent. Camera rotation changes projected coverage, gloss and the hull. Turning the character also changes its orientation relative to the light.

The new portrait uses a skinned vertex mask and regionally filtered normals. A broad convex normal field covers the mouth and nose, easing off toward the jaw. The 95th percentile angle between neighbouring vertex normals went from 27.6° to 12.9° at the mouth, 34.4° to 10.1° at the nose and 20.9° to 15.0° at the chin. At the lateral jaw it stayed near 21°. Ear and neck normals are outside the filter. The eye lift now operates after band selection. Face gloss, the procedural forehead wave and duplicate nose stroke are removed. The original texture still supplies the nose, lip, iris and eyelid artwork. There is no UV remap in this correction.

## Measurements

Widths in mm come from horizontal triangle intersections on the connected portrait, excluding ears, neck and hair, before final character scaling. The original column uses the soft portrait supplied to the illustration pass. The middle column is the previously shipped developer preview.

| Height | Original | Previous V2 | Corrected |
|---:|---:|---:|---:|
| 1350 | 20.74 | 27.17 | 25.77 |
| 1355 | 36.86 | 38.82 | 39.88 |
| 1360 | 49.58 | 48.37 | 50.83 |
| 1370 | 73.40 | 67.98 | 73.03 |
| 1375 | 85.06 | 78.29 | 84.24 |
| 1380 | 96.23 | 88.85 | 95.20 |
| 1390 | 115.82 | 109.22 | 113.73 |
| 1400 | 127.06 | 123.77 | 125.14 |
| 1440 | 146.26 | 146.41 | 146.41 |
| 1470 | 156.14 | 156.14 | 156.14 |

The greatest width restoration among these sections is at 1380 mm. The 1375 mm section is the centre of the original contraction. [Full measurements and exact indices](jaw.json) include the original and revised sets.

## Verification and limitations

The video compares the original on the left and revised portrait on the right. The top row orbits the camera and the bottom row turns the character with fixed lights. Each row runs through 180 real rendered frames at 2° intervals. The static sheets use all 14 requested angles. A tracked cheek patch varied by zero green levels on both camera-only sweeps and 2.33 levels on the revised model turn over the visible sample arc. These probes are local measurements, not artistic scores.

The diagnostic menu next to lighting in the local creator controls renderer uniforms and hull visibility. It does not edit saves. Face planes and eye protection isolate the lighting adjustments. Atlas detail preserves the painted marks together since they share one image. The neutral and normal views show the corrected mesh independently of its painted colors. The studio, daylight, warm and night tests reproduce the creator's key position, intensity and color. The five other lights use white keys along the test axes.

Rig nodes, skinning, animation tracks, original index buffers, texture, morph deltas and hair arrays match the prior files. All five clips played in the creator. The head turn and tilt tests rotate the existing head bone. This rig has no independent expression, mouth or eye animation channels to exercise. [Hair intersection counts](overlap.json) matched the source at rest and both spring limits. The scalp and hair roots overlap. At maximum positive sway there are two existing triangle contacts in the lower front region. At rest there are none. These contacts did not explain the stationary streaks. No hairstyle change was made.

### Browser measurements

Playwright Chromium with Metal, 400 × 400 perspective view, 12 warmup frames and 60 timed intervals per version. Both use a key light and the same camera path. GPU storage is an estimate of geometry arrays and decoded textures with mipmaps, excluding driver overhead, targets and program memory.

| Metric | Before | After |
|---|---:|---:|
| Draw calls in close-up | 7 | 7 |
| Submitted triangles including visible hulls | 44,386 | 44,386 |
| Surface materials + outline materials | 4 + 4 | 4 + 4 |
| Geometry and texture bytes | 7,409,697 | 7,439,733 |
| Async compilation wall time, ms | 46.0 | 28.9 |
| Mean CPU submission, ms | 0.77 | 0.52 |
| Median / p95 interval, ms | 16.7 / 16.7 | 16.7 / 16.7 |

The second compile shared a browser context with the first. Timing differences do not establish a speedup. The portrait adds one float per body vertex and no extra draw pass. [Run data and SHA-256 hashes](checks.json) identify the exact inputs.

## Reproduction and rollback

The published registry retains body_male_alex at assets/bodies/male/alex_body.glb. The local creator injects body_male_alex_v2 in runtimeBridge.ts and serves male_base_v2.glb, crew_tee.glb and shorts.glb from review/alex-v2/creator-dev through /assets/alex-preview/. The animation preview uses the clips in Alex-motion.glb. The parent review directory contains a different, older candidate.

The [before directory](before/) retains the two developer GLBs, shader, generator and earlier render evidence from commit 5dd6f9c. To restore that preview use its body and motion assets together with the prior shader and Viewport3D.tsx from that commit. The Body panel also retains the original Alex v1 wardrobe.

Run from the repository root with the project dependencies, NumPy, SciPy, Chromium and either imageio-ffmpeg or FFMPEG set to an executable.

```sh
python3 scripts/alex/illustrate.py
python3 scripts/alex/jaw-check.py
node scripts/alex/overlap.mjs
node scripts/alex/art-check.mjs
node scripts/alex/face-check.mjs
node_modules/.bin/tsc -p apps/creator --noEmit
(cd styleguard && node_modules/.bin/vitest run tests/alex-face.test.ts tests/style.test.ts)
```
