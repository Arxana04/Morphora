# Alex · male_base_v2

**Review candidate, 16 December 2026.** The live Morphora registry still resolves Alex v1. No approval, release or automatic save conversion has taken place.

Open [Alex.html](Alex.html) in a WebGL 2 browser to orbit the actual dressed character, switch between bind pose and five motion clips or toggle wireframe, skeleton and the crew tee. The viewer runs offline.

- [Alex.glb](Alex.glb) is a 1.700 m dressed scene with one humanoid rig and separate body, hair, crew tee and shorts. [Alex-motion.glb](Alex-motion.glb) adds the five Morphora clips. The face artwork and hair are derived from Alex's source, with reduced triangle density.
- [Six angles](six-views.png) show front, left three-quarter, left, back, right and right three-quarter. [Neutral material](neutral.png) uses the same rotations and pose. Both use fixed orthographic projection and lights.
- [Comparison](comparison.png) alternates v1 and v2 for dressed appearance, wireframe and skeleton. [Technical views](technical-views.png) show wireframe, skeleton, joint centres, proxy capsules, blended bone colours and half-head guides. [Pose probes](poses.png) show test rotations in place. The crouch probe tests joint angles without translating the root or solving foot placement.
- [Portrait comparison](portrait.png) shows the original on the left and the budgeted revision in the middle and right. The reduction preserves the face texture but makes the hair tips more angular and exposes small gaps along the fringe. [Hands](hands.png) show open, grip, fist and pointing probes. [Feet](feet.png) show the arch, forefoot, wireframe and toe articulation. The thumb web, finger ends and toe shapes still read as simplified at this scale.
- [Audit](AUDIT.md) describes the original importer and disconnected anatomy. [Backup](alex-v1.glb) and [original catalog snapshot](registry-v1.json) are retained. The source character-library MIT attribution applies to the derivatives. See the repository's styleguard/reference-assets/CHARACTER-LIBRARY-LICENSE.txt.

## Geometry and bind pose

The [quad cage](cage.obj) has 5,232 vertices and 5,230 quads. It is a single closed orientable surface from the neck through the fingers and toes. Every edge has two faces and the Euler characteristic is 2. The separate portrait, ears and hair retain their attachment convention. The head and neck meet by overlap under the jaw. Each hand has five independently skinned digits. Five shaped toes on each foot share the existing toe pivot. The [fitting body](male_base_v2.glb) contains the entire torso and pelvis beneath the [shirt](crew_tee.glb) and [shorts](shorts.glb). Use [region vertex indices](regions.json) only with the exact fitting body. [Capsules and rest pivots](collision_proxies.json) are authoring references in millimetres. The game collision controller does not load these automatically.

| Measurement | v1 | Candidate |
|---|---:|---:|
| Skin incl. head and ears, triangles | 98,352 | 15,510 |
| Hair, triangles | 44,768 | 4,223 |
| Shorts, triangles | 1,144 | 1,152 |
| White tee, triangles | 4,704 | 1,672 |
| Dressed total, triangles | 148,968 | 22,557 |
| Shoulder pivot from centre, mm | 180.5 | 172 |
| Shoulder pivot above sole, mm | 1,279 | 1,253 |
| Wrist from centre, mm | 201 | 231 |
| Heel to toe in Z, mm | 207 | 237 |
| Skin width incl. hands, mm | 458.5 | 499.5 |
| Skull to sole, mm | 1,576.9 | 1,576.9 |
| Skull to chin, mm | 229.2 | 229.2 |

Lengths in the table are measured after the original proportion edits in authoring rest space. The final dressed export follows Morphora's height convention and includes hair. At 6.88 skull units, Alex stays close to the seven-head guide. Retaining the head size and leg lengths keeps the existing portrait and lower-limb pivots. The bind pose is a relaxed shallow A, +Y up, +Z forward, with palms inward. It is distinct from the animated idle.

The names and hierarchy of all 62 bones remain humanoid_v1. New inverse binds account for the source scale and the revised shoulders, elbows, hands and fingers. Keep the revision together with its counterpart garments. Rebinding v1 clothing by name alone retains incorrect inverse matrices. The six existing controls and neck thickness use position deltas. Additional body types remain unapproved.

## Validation and limitations

The final intersection run found zero body self-intersections, body-to-outfit intersections or shirt-to-shorts intersections across 10 lean pose checks, 60 runtime samples and 204 retargeted source samples. Three of the five additional preset checks failed. [Checksums](checksums.json) identify the exact review files. All four tests across the male and female reconstruction suites passed. The shared-types package also passed its TypeScript check.

[GLB verification](export-checks.json) records hashes, Khronos diagnostics, precise height, reloaded clips and garment intersection counts. The runtime test exercises optional migration, loading, the master skeleton, attachment of hair and modular garments, height and GLB round-trip with a nonzero neck target.

[Ground sampling](ground.json) uses four subdivisions of each source interval to detect between-key foot dips. The motion file corrects only vertical hips travel. Idle and walk hold the lowest sole at ground height. Run, sprint and jump retain flight intervals. Horizontal foot sliding, dynamic balance and gameplay collision response still require an in-engine pass. No separate combat attack library or interchangeable shoe set was present for end-to-end testing.

[Motion checks](validation.json) count intersecting triangle pairs. The test covers the neck-to-toe cage, excluding head and hair. It samples 12 instants per clip. It checks garment self-contact at rest, not at every frame. The five runtime clips use Morphora's tracked locomotion data. The separate 17-clip source-library pass uses the retargeter in scripts/alex/retarget.mjs, which maps abbreviated limb names, offsets hip height, limits finger flexion to 0.65 rad per joint and uses the thumb's closing axis for locomotion. It adds 0.065 rad of upper-arm spacing and 0.026 rad of thigh spacing for lateral travel, with a 1.92 rad limit on lower-leg flexion. These corrections change the joint trajectories but preserve clip timing. Verify stride and contacts in the game before enabling these adapters outside review. The [initial library pass](before-retarget.json) is retained for comparison. These extra clips are not bundled with the viewer. The isolated pose probes use independent joint rotations, including a tighter fist.

[StyleGuard](styleguard_v2_report.json) ran with a versioned, in-memory reference. Body, shirt and shorts received PASS_TECHNICAL and zero Khronos errors or warnings. This result is insufficient for release. The shoulder, torso, pelvis and foot probes found surfaces for every male preset. On lean, the garment motion checks still flag local stretch, compressed triangles and shirt self-contact. Hip-to-fabric distances exceed the default threshold. StyleGuard also detects the source hair's standard PBR material. The physiological fitting probes and the direct triangle checks measure different properties. Keep the existing thresholds in place.

The athletic, muscular and heavy settings still have intersections. Continue with corrective shapes and weight painting around the underarm, inseam and elbow and knee folds. Review the thumb web, nail detail and the reduced fringe close up. For production sign-off, use a DCC tool with manual quad loop editing, pose-space corrections, garment pattern editing and weight painting. The procedural cage and generated collision proxies do not replace that review.

### Legacy wardrobe

The *_fit.glb variants are experiments only. The separate legacy rest audit uses the academy shirt's registered armFit setting. Counts measure triangle pairs, including trim and folded panel contacts. Lower body contact alone does not establish that an item is wearable.

| Item | Body contacts before → fitted | Fabric self-contacts before → fitted |
|---|---:|---:|
| Academy shirt | 1,239 → 304 | 1,665 → 2,610 |
| Charcoal overshirt | 460 → 92 | 555 → 558 |
| Trousers | 601 → 0 | 64 → 406 |

Re-cut the legacy sleeve openings and separate the folded panels before promotion. These variants are excluded from the preview's default outfit.

### Browser profile

[Profile](profile.json) used Chromium with ANGLE Metal on Apple M3 at 716 × 633, one shared skeleton, walk playback, 12 warmup frames and 60 measured intervals. The host was busy during profiling. Frame intervals include browser scheduling. Submission time is CPU time and texture memory is estimated from decoded dimensions plus mipmaps.

| Metric | v1 dressed | v2 dressed |
|---|---:|---:|
| Rendered vertices summed across draws | 127,616 | 11,756 |
| Materials / draw calls | 4 / 4 | 4 / 4 |
| Texture memory estimate | 5.32 MiB | 5.32 MiB |
| Median / p95 frame interval | 16.7 / 16.7 ms | 16.7 / 16.8 ms |
| Mean animation update | 0.182 ms | 0.185 ms |
| Mean render submission | 0.663 ms | 0.662 ms |

The default v2 geometry and hair are inside the 20,000-triangle body budget at 19,733. The outfit adds 2,824. See the per-file morphBytes entries in validation.json for uncompressed position delta costs. This run shows no median frame-rate increase.

## Migration and reproduction

Keep saved body_male_alex@1.0.0 configurations and the original garment references intact. The opt-in migrateMaleBodyV1ToV2 function returns a separate configuration with retained skin tone, height, morph values and proportions. It substitutes the two v2 garments and supplies appearance warnings. Only resolve that copy against a review registry, as demonstrated by tests/unit/male-v2-reconstruction.test.ts. Reload the source save to revert. Promote a separate body_male_alex_v2 record only after visual approval and fitting validation. Preserve historical StyleGuard reports with their original reference hashes.

From the repository root with NumPy, SciPy, the workspace and StyleGuard dependencies, and Playwright Chromium installed, use these commands. The optional source-library path points to the original MIT character-library checkout. Omit the GLB argument to run only the local probes and five tracked motions. The full evidence audit needs the 17-clip pass.

```sh
python3 scripts/alex/glb.py
python3 scripts/alex/build.py
python3 scripts/alex/package.py
python3 scripts/alex/motion.py
python3 scripts/alex/refit.py
node scripts/alex/verify.mjs
node scripts/alex/viewer.mjs
node scripts/alex/check-viewer.mjs
node scripts/alex/render.mjs
node scripts/alex/profile.mjs
node scripts/alex/test.mjs "$CHARACTER_LIBRARY_DIR/Alex/exports/InPlace.glb"
styleguard/node_modules/.bin/tsx scripts/alex/styleguard-validate.mjs
node_modules/.bin/vitest run tests/unit/male-v2-reconstruction.test.ts
python3 scripts/alex/audit.py
```
