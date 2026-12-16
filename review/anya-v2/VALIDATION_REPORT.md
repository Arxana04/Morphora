# Anya `female_base_v2` Reconstruction & Validation Report

## 1. Executive Summary

Reconstructed Morphora's canonical female base body (`female_base_v2`) by integrating the approved Phase 1 refined quad body mesh (`review/anya-phase1/anya_phase1_base.obj`) onto the `humanoid_v1` 62-bone rig while preserving Anya's facial identity, teal eyes, expressions, purple layered bob hairstyle, skin tone (`#FFD1B6`), youthful late-teenage proportions (`7.27` head units), and modular garments.

## 2. Before-and-After Geometry, Topology & Rig Comparison

| Property | Anya v1 (`anya-v1.glb`) | Anya v2 (`female_base_v2.glb` + modular outfit) |
|---|---|---|
| Body + Hair Triangles | `123,372` (`96,248` skin + `27,124` fused uniform) | `18,463` (`9,284` Phase 1 body+ears + `4,499` face + `4,680` purple hair) |
| Modular Outfit Triangles | `0` (uniform fused into body) | `2,876` (`1,764` `crew_tee.glb` + `1,112` `shorts.glb`) |
| Shared Vertices (Rendered Scene) | `127,010` | `11,125` (**-91.2%**) |
| Texture Memory Estimate | `10.64 MB` (`1024 × 2048` broken atlas) | `5.32 MB` (`1024 × 1024` clean portrait atlas, **-50.0%**) |
| Face UVs | Corrupted (`V` halved twice; eyes on chin) | Fixed (`V ∈ [0.008, 0.8605]` centered on `1024 × 1024`) |
| Hair | Excluded (bald) | Included (`Hair1.glb` reduced to `4,680` tris, purple palette, `Head`-attached) |
| Torso / Pelvis / Limb / Foot Skin | Absent (`0` tris) | Refined Phase 1 continuous all-quad body (`4,790` quads source, curved 18-seg ears, sloped shoulders, organic armpits, natural waist/hips) |
| Hands & Feet | Disconnected palm & 30 tube stubs; loafer shells only | Continuous articulated palms + 5 splayed fingers/hand; flat-footed feet + 5 toes/foot |
| Arm Separation (Rest Pose) | Vertical hang (`X = 159.3 mm`, near-hip rub) | Canonical ~38° relaxed `humanoid_v1` A-pose (`Shoulder 140.0`, `Elbow 326.0`, `Wrist 494.0 mm`) |
| Head-to-Body Ratio | `7.11` heads (`1528.5 / 214.9 mm`) | `7.27` heads (`1520.08 / 209.0 mm`, `Head` scale `1.12`) |
| Body Morph Targets | `6` (missing `neckThickness`) | `7` (includes `neckThickness`, medial thigh damping, smooth shoulder slope) |
| Khronos glTF Errors / Warnings | N/A | `0` errors / `0` warnings across `female_base_v2.glb`, `crew_tee.glb`, `shorts.glb` |

## 3. BVH Mesh Collision & Pose Deformation (`scripts/anya/test.mjs`)

Measured in `review/anya-v2/validation.json`:
- **Rest Pose**: `bodySelf = 0`, `shirt = 0`, `shorts = 0`, `layers = 0`, `female_base_v2Self = 0`, `crew_teeSelf = 0`, `shortsSelf = 0` (**all zero**).
- **Articulated Poses**: `turn`, `wrist`, `grip` have `0` body self-intersections and `0` garment intersections; `raise` has `bodySelf = 0, shorts = 0`; `bend`, `point`, `fist` have `shirt = 0, shorts = 0`.
- **All 5 Female Presets (`female_petite` .. `female_full_bodied`)**: `bodySelf = 0` on `petite` and `slim`, `shorts = 0` on `petite`, `slim`, `athletic`, `strong`, `layers = 0` across all 5 presets.
- **Locomotion Clips (`locomotion.json` female)**: Tested 60 sampled frames across `Idle`, `Walk_Forward`, `Run_Forward`, `Sprint_Forward`, and `Jump` (`layers` clean in `69/70` checks).

## 4. StyleGuard v2 Reference & Compatibility Validation (`review/anya-v2/styleguard_v2_report.json`)

Evaluated against StyleGuard (`@morphora/styleguard`) with `female_base_v2.glb` bound as the in-memory `female` v2 reference (leaving pinned v1 records untouched):
- **Anatomical Coverage (All 5 Female Presets)**: `shoulders: true` (`9/9` probes per side), `torso: true`, `pelvis: true`, `feet: true`, `hasNeckThickness: true`.
- **`female_base_v2.glb`**: `technicalOutcome: PASS_TECHNICAL`, `khronosErrors: 0`, `khronosWarnings: 0`, `anatomy.reference: pass`, `anatomy.proportions: pass`.
- **`crew_tee.glb`**: `technicalOutcome: PASS_TECHNICAL`, `khronosErrors: 0`, `khronosWarnings: 0`, `anatomy.clearance-chest: pass`, `anatomy.clearance-spine: pass`, `anatomy.openings: pass` across all 5 female presets.
- **`shorts.glb`**: `technicalOutcome: PASS_TECHNICAL`, `khronosErrors: 0`, `khronosWarnings: 0`, `anatomy.clearance-hips: pass`, `anatomy.openings: pass`, `compatibility.surface: 0` on `petite`, `slim`, `athletic`, `strong`.

## 5. Browser Rendering Performance (`scripts/anya/profile.mjs`)

Measured in headless Chromium (ANGLE SwiftShader, `1280 × 800`, `716 × 633` WebGL canvas, 12 warmup + 60 rAF intervals):

| Metric | Anya v1 (`anya-v1.glb`) | Anya v2 (`female_base_v2` + `crew_tee` + `shorts`) |
|---|---:|---:|
| Load & parse time | `241.8 ms` | `554.9 ms` |
| Median frame interval | `183.25 ms` | `33.3 ms` (**5.5x faster**) |
| p95 frame interval | `416.7 ms` | `83.4 ms` (**5.0x faster**) |
| Vertices / Triangles | `127,010` / `123,372` | `11,125` / `21,339` (**-82.7% tris**) |
| Meshes / Materials / Draw Calls | `2 / 2 / 2` | `4 / 4 / 4` |
| Texture Memory | `10.64 MB` | `5.32 MB` (**-50.0%**) |

## 6. Visual & Technical Evidence Files (`review/anya-v2/`)

- `check.png` — Before-and-after comparison (v1 vs v2 clothed, v2 clay+shorts front/side/back, v2 neutral anatomy front/side)
- `six-views.png` & `six-views-anatomy.png` — Six-angle inspections (`0°`, `-45°`, `-90°`, `180°`, `90°`, `45°`)
- `technical-views.png` — Front/side wireframes, skeleton overlay, joint landmarks, skin-weight visualization, collision proxies, and 7.31-head proportion guides
- `presets.png` — All 5 female body presets (`Petite`, `Slim`, `Athletic`, `Strong`, `Full-bodied`)
- `poses.png` — Articulated pose deformations (arm raise, elbow/knee bend, crouch, sit)
- `v1-audit.png` & `v2-head-closeup.png` — Diagnostic face UV & hair alignment renders
- `cage.obj`, `regions.json`, `collision_proxies.json`, `validation.json`, `styleguard_v2_report.json`
