# Beast Hybrid V1 · local review candidate

[Export](../../assets/bodies/beast/beast_hybrid_v1.glb) · [Six views](six.png) · [Details](details.png) · [Wireframe, rig and weights](technical.png) · [Motion samples](motion.png) · [Measurements](report.json)

Asset commit `c873e24194f42d66717bee24a9159641913a745a`. The SHA-256 digest, joint positions in metres, hierarchy, bounds, vertex influence counts and individual morph checks are recorded in the measurements. The standard is [beast_hybrid_v1](../../styleguard/standards/beast-hybrid.standard.json). Approval is pending.

## Inheritance and scope

The user supplied the neutral six-view concept. Rights beyond project review are unverified. The requested tailless anatomy supersedes the pictured tail. No tail, clothing, species features or character identity are included.

Alex V2 2.0.0, digest `a433c7d4cc1d44f71d264cf131f8cecba9540049bfbb067839ab0ca76808481a`, supplies the humanoid joint naming and anatomical benchmark under canonical inheritance 1.0.0. No human preset, position stream, animation or approval was copied. The new digitigrade stance and hands require independent geometry. The editable source uses bilateral implicit muscle fields, triangulation and simplification. There is no quad retopology cage.

The neutral rest export is one closed 9,902-vertex, 19,800-triangle skinned surface with smooth vertex normals and a cylindrical UV projection. UV overlap makes this unsuitable for finished painted textures. The head is continuous at the neck. Head replacement currently requires editing the source and rebaking. The Head joint is the extension anchor.

The 68-joint humanoid_v1 hierarchy adds digitigrade_v1 Hock and Metatarsal between LowerLeg and Foot on each side and four toe branches. Each hand has five three-joint rays. Four normalized influences are stored per vertex. The neutral eye joints are reserved for future eyes. Human clips need retargeting before use. The five native diagnostic clips are motion probes. Foot sliding, joint compression, ground reaction and balance are **unverified**. Maximum local edge stretch in Run is 2.83×. This blocks motion approval.

## Editing and fitting

The registry exposes 27 independent position targets with zero defaults. Each target at one and all targets at one preserve positive signed areas against rest triangles. Arbitrary blends, extreme poses and repositioning joints after proportion edits are **unverified**.

Load the registered preview via AssetLoader and capture beastBinding before posing. Use read() for the full fitting surface, read('live') for deformation, and bind() for a revision-checked garment reference. No collision proxy or visibility mask is substituted for skin. The chest probe tests rest fitting and stale-shape rejection. Shoulder, underarm, waist, trouser, hock and shoe clearance on actual garments are **unverified**. No human preset is claimed compatible. This is a registry asset without a Creator preset or Anime models card.

## Reproduce from repository root

Use an isolated Python environment with scripts/beast/requirements.txt installed.

```sh
python scripts/beast/build.py
node scripts/pin-preview-assets.mjs
python styleguard/beast.py
pnpm exec vitest run tests/unit/beast.test.ts tests/unit/styleguard-contract.test.ts
```

Review images are orthographic diagnostic renders from decoded GLB buffers. The weight panel displays the dominant influence magnitude. Motion checks evaluate 25 samples per clip. Self-intersections, animation-ready edge flow, full StyleGuard publication review and artistic acceptance remain **unverified**.

## Verification

Build and typecheck passed. All 195 workspace tests and 24 Playwright tests passed with one Metal worker. The browser run exposed duplicate blink code when the shared renderer wrapped an earlier hook. Commit e8ce3b9 makes registration idempotent.

The Beast preflight passed 21 checks. The separate StyleGuard suite passed 66 tests and failed four human reference checks in alex-face, anime-v2 and preset-review. The reviewed anime.ts hash starts with 0f3203ea, while origin/main at 5490e53 and this branch both contain 1a8fd66a. The protected records were left intact. These checks require a fresh human asset review.
