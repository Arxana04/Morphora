# Motion and spring testing

StyleGuard 0.3 adds an optional motion pass. In the dashboard, choose **Run motion tests** under **Inspection**. The worker checks every claimed preset. Open **Motion results**, select a clip and click a numbered sample. Amber samples have findings. Red markers locate contact and estimated embedded hair. A mint marker locates the triangle with the largest edge ratio when stretch is flagged. Rotate or zoom for detail. Choose **Neutral pose** to reset. The twelve standard PNGs stay in neutral pose.

Run from the styleguard directory after the build.

```sh
./bin.mjs render fixtures/valid/crew.glb --motion --report reports
./bin.mjs validate fixtures/motion/strand.vrm --motion --report reports
```

Pass `motion: true` to the TypeScript validator and optionally provide a `progress(label)` callback. The default static pass records motion as skipped. Technical failures stop motion. Unavailable references block technical acceptance. The summary in `physics.motion` counts samples, affected clips, incomplete scans and peak values. Each `physics.clip` contains one preset and one motion, including times in seconds, per-sample counts and contact evidence. Missing layers use null. Fields ending in Mm use bind-space millimetres.

## Inputs and sampling

| Motion | Input | Samples per preset |
|---|---|---:|
| Idle, walk, run, sprint, jump | Alex or Anya InPlace tracks | 12 each |
| Head turn, crouch, arm raise, torso twist, combat stance | Scripted joint sweeps | 9 each |

The suite inspects 105 samples per preset, including endpoints. A loop can repeat the first pose at the end. The five source clips preserve canonical rotations and hip translation relative to rest. The source files use 48 Hz tracks and 60 Hz for jumps. The extractor checks timing and interpolation, maps side prefixes and retains seven decimal places. Finger, prop and other noncanonical tracks are excluded. The procedural poses exercise joint ranges and bilateral motion. They carry no claim of production choreography.

The [source manifest and tracks](../reference-assets/animations/locomotion.json) include the SHA-256 of each source GLB. They derive from the local [character-library](https://github.com/Arxana04/character-library) checkout under its [MIT notice](../reference-assets/CHARACTER-LIBRARY-LICENSE.txt). Regenerate with `CHARACTER_LIBRARY_DIR=/path/to/character-library node reference-assets/animations/extract.mjs`. The built validator runs locally without that checkout.

## What the numbers mean

- The engine applies the same preset and transforms to asset and reference, interpolates rotations with quaternion slerp and updates rigid socket attachments. It bakes fixed morph weights once and recomputes world-space vertices from the original positions, current bone matrices and inverse binds. Each sample refits the acceleration structures before testing actual triangles.
- Skin, shorts and self counts are intersecting triangle pairs. The self scan excludes shared vertex positions. Each contact kind keeps up to six spatial samples with primitive and triangle indices. Region labels use the neutral reference triangle to track a moving body part. Contact includes intentional touching. Meshes can fully contain one another without a crossing.
- Stretch is the current length of an edge divided by its neutral length on the same preset. Edges under 1 mm are excluded. A triangle is counted once if any eligible edge exceeds 1.65×. Collapse counts triangles falling below 20% of their neutral area. Each metric is local. A peak ratio says nothing about the percentage of fabric stretched.
- Attachment drift tracks a fixed surface vertex near each selected joint or socket against the original bone-relative location. Hair displacement takes the maximum deviation from rigid head movement. Up to 256 hair samples near the head are tested for surrounding skin on four horizontal rays and depth above 8 mm. This is an estimate on open meshes.
- Spring profiles use the Pixiv VRM spring runtime and the submission's own colliders. Joint states reset at each clip. Integration steps are at most 1/60 s. The validator checks finite transforms, joint lengths, angular changes and displacement, then saves spring rotations for pose replay. A 55° single-step change, 45 mm anchor drift or 180 mm hair displacement triggers review. A model without springs has a skipped simulation check. The [strand fixture](../fixtures/motion) uses a weighted strand and one sphere collider. Run `node fixtures/spring.mjs` to regenerate it.

## Limits

The [motion standard](../standards/motion.standard.json) contains initial review thresholds, a 75,000-triangle limit and a 128-spring-joint limit. The [contact budget](../standards/anatomy.standard.json) applies separately to each scan. Incomplete counts are lower bounds. Warnings leave evidence available for review. A passing technical gate does not certify motion quality.

The [reference coverage limits](ANATOMY.md) also apply in motion. Missing torso and shoulder skin prevents full clearance checks. Sampled frames can miss brief contacts. This suite does not simulate cloth, retarget arbitrary rigs, check every custom animation, or establish long-duration spring stability. The scripted poses, thresholds and fixtures have no maintainer art approval.
