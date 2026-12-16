# Anya Before Reconstruction (`anya-v1.glb`)

Audited the shipped v1 GLB (`assets/bodies/female/anya_body.glb`), importer (`scripts/import-character-library-bodies.mjs`), source `anya/character/design/actor.py`, `ModularCharacterAssembler`, and `humanoid_v1` rig on 16 December 2026. The recoverable backup snapshot `review/anya-v2/anya-v1.glb` has SHA-256 `175dcc7c4ca74b3f7b8cfc74283a2d880eeac5d16a47c4c6cd553606919c79cf`. `review/anya-v2/registry-v1.json` preserves the v1 registry metadata. The original `assets/bodies/female/anya_body.glb` remains untouched.

## Dimensions, Topology, and Rig Measurements

Run `python3 scripts/anya/glb.py` to reproduce component bounds and world rest pivots in mm:

- **Vertex / Triangle Budget**: `63,505` shared vertices; `123,372` total triangles across 2 primitives (`96,248` `mat_body_skin` triangles across 40 disconnected components + `27,124` `mat_outfit_base` uniform triangles across 36 disconnected components).
- **Texture**: `1024 × 2048` embedded PNG (`~10.64 MB` estimated texture footprint in Morphora).
- **Skeleton**: `62` joints (`26` `humanoid_v1` core bones + `30` finger joints + `5` tie joints + `1` hair root), 4 skin weights per vertex, `0` embedded animation clips, `0` collision proxies.
- **Scale & Authored Bounds**: `Root` scale `0.895`, `Head` scale `1.16`, `LeftUpperArm`/`RightUpperArm` scale `0.903`, `LeftHand`/`RightHand` scale `0.846`. Authored raw positions span `Y = 43.5–1735.9 mm`; world rest positions span `Y = 0.0–1528.5 mm` (`1.5285 m` unscaled height, `±219.4 mm` width at pleated skirt hem).
- **Head-to-Body Proportions**: Skull crown `1528.5 mm`, chin `1313.6 mm` (`214.9 mm` head height, `7.11` head units).
- **World Joint Pivots (mm)**:
  - `Hips`: `(0, 820.3, 0)` | `Spine`: `(0, 909.8, 0)` | `Chest`: `(0, 1070.9, 0)` | `UpperChest`: `(0, 1142.5, 0)` | `Neck`: `(0, 1267.8, 0)` | `Head`: `(0, 1325.0, 0)`
  - `LeftShoulder`: `(53.7, 1214.1, 0)` | `LeftUpperArm`: `(159.3, 1205.1, 0)` | `LeftLowerArm`: `(159.3, 954.6, 0)` | `LeftHand`: `(159.3, 744.5, 0)` — arms hang strictly vertically (`X = 159.3 mm`) with minimal hip/thigh clearance.
  - `LeftUpperLeg`: `(71.6, 820.3, 0)` | `LeftLowerLeg`: `(71.6, 446.2, 0)` | `LeftFoot`: `(71.6, 80.6, 0)` | `LeftToes`: `(71.6, 26.9, 116.4)`
- **Morph Targets**: 6 position deltas (`bodyMass`, `muscularity`, `shoulderWidth`, `chestWidth`, `waistWidth`, `hipWidth`). `neckThickness` is missing.

## Observed Defects (Verified by `glb.py`, StyleGuard, and `v1-audit.png`)

1. **Corrupted Facial UVs**: `scripts/import-character-library-bodies.mjs` called `sculptAnimeGeometry(positions, uvs, true, 0.5)` against a `1024 × 2048` atlas whose face region already occupied `V ∈ [0, 0.5]`. Multiplying `V` by `0.5` crushed all face UVs into `V ∈ [0.002, 0.215]`, placing Anya's teal eyes on her chin, clipping her nose and mouth off the face mesh, and wrapping eye strokes onto the side jawline (`review/anya-v2/v1-audit.png`).
2. **Missing Hair**: Hair (`Hair0.glb`–`Hair3.glb` from character-library) was excluded from `anya_body.glb`, leaving Anya bald in v1.
3. **Missing Torso, Pelvis, Upper-Arm, Leg, and Foot Skin**: Stripping `mat_outfit_base` reveals `0` skin triangles for the torso, ribcage, back, shoulders, clavicles, pelvis, hips, upper arms, elbows, thighs, knees, calves, ankles, and feet (`v1-audit.png` panels 3–5). Only head, ears (`6,050` verts each), a floating neck strip (`Y = 1223.0–1387.3 mm`), disconnected forearms (`Y = 736.4–930.3 mm`), disconnected palms, and 30 floating finger cylinder segments exist. StyleGuard `audit:references` records `torso: absent`, `pelvis: absent`, `feet: absent`, and `0/9` shoulder probes on both sides.
4. **Fused Non-Modular School Uniform**: `27,124` triangles of blouse, collar, bow/tie, pleated skirt, tights, and loafers are merged into `AnyaBodyMesh` (`mat_outfit_base`) with no separate garments or interchangeable footwear.
5. **Disconnected Hand / Neck Topology & Excessive Head Density**: Palms and 15 finger segments per side have open boundaries that separate during curl; head/ears consume `46,261` vertices (`~73%` of all vertices) while articulated limbs lack joint loops.
6. **Zero Collision Proxies**: No anatomical collision geometry exists for hair or garment validation.

## Reconstruction Strategy

Rebuild the entire body below the head as a single continuous, closed, watertight quad-based anatomical surface (`female_base_v2`) in world rest space (`humanoid_v1` + 30 finger joints, aligned relaxed A-pose), preserve Anya's sculpted head and ears with corrected `1024 × 1024` portrait UVs (restoring teal eyes, blush, nose, and smile), attach Anya's signature purple layered bob hairstyle (`Hair0.glb` reduced cleanly onto `Head`), add all 7 body morph targets (including `neckThickness`), export neutral collision proxies and fitting reference metadata, and tailor separate modular white crew-neck T-shirt (`crew_tee.glb`) and black shorts (`shorts.glb`).
