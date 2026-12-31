# Character presence review

This component review covers the Creator selection flows for Alex and Anya V2. Alex’s foundation is `body_male_alex_v2@2.0.0`, lean preset, composed eyes, resolved by `scripts/studio-catalog.ts` from `review/alex-v2/creator-dev/male_base_v2.glb`. SHA-256 is `a433c7d4cc1d44f71d264cf131f8cecba9540049bfbb067839ab0ca76808481a`. The starting code revision is `ec561552cbf5ab100f5c9f004ec0618396653eb3`. No library approval is claimed.

Anya uses `body_female_anya_v2@2.0.0`, the slim preset, low twins, crew tee and shorts. Ruby Doll and Pink Doll are optional portrait paints for Anya V2. They use the existing UV layout and retain the iris color override. Run `pnpm test:e2e anya-eyes.spec.ts --workers=1` to review both styles and restore the original eyes. Gaze, blink calibration, extreme sliders and GLB round-trips for these paints remain **unverified**.

## Runtime scope

The scene keeps the original skeleton, bind transforms, skin, garment and hair assets. The assembler adds relative mouth-corner and width targets to its instance geometry using head space and existing portrait landmarks. The existing jaw weights, native expressions, eye controls and portrait shader still participate. Painted eyes retain their original rendering limitations. The introduction does not author a saved pose or clip. The name uses the ordinary character configuration and save path.

## Reproduction

1. Run `pnpm check` at the root. The presence test assembles the preview, samples the skinned body during a right-hand wave with a smile and an A vowel, releases it and compares world-space positions. A still sequence must fail. The edge check reports stretch extrema and catches collapse. It cannot detect a visually pinched shoulder by itself.
2. Run `pnpm build` and `pnpm test:e2e presence.spec.ts --workers=1`. Inspect wave and waiting captures in Playwright's test output. Confirm the right palm, eyes, active speaker, naming form and restored editor. Review a second run at a narrow viewport and with reduced motion.
3. Repeat with alternate heads, heights, hair, sleeves and layered clothing. Capture front, three-quarter and side views of blink closure, speech, hand contact and arm elevation. Check the rendered skin separately from masking and collision proxies. Reimport an export and compare pose, rig, clip inventory and neutral expression.

## Open review

**Unverified** until separately reviewed on each compatible assembly are eyelid contact and eye intersections, lip and teeth contact, finger and joint volume, garment clearance, secondary motion stability, and exported motion. The runtime logs missing gesture or face support. Automated surface checks and rig ranges alone cannot certify these visual requirements.

## V2 corrective review

Local candidate on `fix/presence-anatomy-v2`, based on `d479d59`. [Open the comparison viewer](../presence/evidence/index.html) locally. Each character requires a separate review. Neither has visual approval.

### Findings and execution path

1. `apps/creator/src/presence/director.ts` used the current typewriter cursor as a speech clock. In `packages/rigging/src/presence.ts`, `perform` applied a cosine to each letter and stacked speech, jaw and smile. The first version of `smile` coupled cheek puff to every positive smile and drove squint linearly. The portrait already has a different resting mouth arc on each head. The same 30-pixel displacement steepened Anya's upturned seam. `articulation.ts` now schedules grouped sounds and pauses independently of reveal. Lip seal, rounding and jaw travel modify smile response. Cheek lift is a separate relative shape. The painted aperture, jaw and cheek use different controls.
2. The old `gestures.friendlyWave` applied a lifted arm immediately and never authored a descent. `handToChest` switched upper-arm twist from −52° to +34° at 1.6 seconds. The new curves prepare, raise, wave twice and lower the hand. The chest cue samples the surface of the torso and upper clothing, then blends a reach from `PoseRig.reach` into the approach. The ray measures the wrist target, not finger contact. The pose still passes through `PoseRig.apply` and its anatomical basis, bind offsets and jaw pivot. No evidence justified moving every skeleton pivot or rewriting the approved source meshes.
3. `Viewport3D` supplies the live body and rig. `afterMotion` gives clips, pose editing and the anatomy inspector priority. `CharacterAssembler.holdPose` restores the previous temporary buffer, applies the rig, sets facial channels and updates the existing elbow and garment correctives before sampling the mesh. Previously `bindPoseCorrectives` ran on render, so offline measurements missed these shapes. Hair and tissue run after the pose. The card overlay still blends bone transforms after the solver during the initial 550 ms. The raw wave measurements do not certify this transition.
4. The previous `animatedSurface` accepted any finite positive edge length. The four baseline samples gave 0.109–1.845 for Alex and 0.136–2.042 for Anya. These reflect the old CPU path including its omitted render callbacks. The bind-space and posed lengths diverged particularly at the bent elbow, shoulder and hip. The new `strain.ts` corrects distance and triangle area in posed space, using the inverse blended skin linear transform to transfer the delta to a temporary pre-skin attribute. The original position attribute remains the source for each frame and export. The solver is bounded and cannot guarantee volume or eliminate self-intersection. Authored bone scales, weights, indices and source files remain unchanged.
5. The validator now checks individual edges and triangle areas before computing summary values. Ordinary limits are 0.80–1.25 and joint limits are 0.60–1.50. Area diagnostics use the squared limits. Reference normals must be transported with the pose before testing orientation. No world-axis normal comparison is valid for a rotating limb. The mesh regression samples world positions in double precision because small triangles on Anya's crown lose significant area precision after rounding to float32. The live GPU path still requires a separate visual check.

### Reproduction and limits

Run `pnpm build`, use the built Creator preview on port 4173 and run `node styleguard/presence/render.mjs styleguard/presence/evidence/after`. The harness uses Three.js, orthographic cameras, fixed lights and the shipped character assembler. Front and face sheets show rest, soft smile, cheerful, closed eyes, sealed lips, A, O and curious. Body sheets show authored rest, wave, high arm, bent elbow, wrist, head rotation and the two chest samples. The high-arm, isolated elbow, wrist and head poses are raw rig controls for comparison. The multi-angle body sheets include a rear view. The gestures sheet shows the four performances in order, 16 frames each. Expression rows wrap every four cells, with six samples per expression at 0, 25, 50, 75, 100 and 0 percent. These are reference renders, not signed review artifacts.

Use Shift+A in development and select Animation to pause, step, scrub and inspect calibration, facial channels, corrective weights, jaw pivot and portrait landmarks. The portrait bindings describe UV points. They do not establish independent three-dimensional eyeball, teeth or tongue geometry. Other heads report unsupported portrait binding. `facialContact` rejects missing physical measurements rather than inferring a pass from painted features.

**Outstanding** follow-up includes calibrated normals and local volume tests for every region, collision and penetration measurements, physical eye and oral geometry, alternate heads and body types, finger and ground contact, clothing and hair clearance across the wardrobe, GPU performance and independent visual sign-off. No production-readiness claim is made.

### Measured candidate

Generate the skeletal and neutral-release reports with `PRESENCE_EVIDENCE=1 pnpm exec vitest run tests/unit/presence.test.ts`. Run `node styleguard/presence/verify.mjs` to check viewer assets and the two 256 px neutral face crops. Both crops matched at every RGBA value in the local comparison.

| Default assembly | Samples | Edge ratio range | Triangle area ratio range | Max release residual (m) |
| --- | ---: | ---: | ---: | ---: |
| [Alex](../presence/evidence/after/male-wave.json) | 30 | 0.839–1.213 | 0.771–1.260 | 0 |
| [Anya](../presence/evidence/after/female-wave.json) | 30 | 0.823–1.135 | 0.762–1.359 | 4.45 × 10⁻¹⁶ or less |

The measured run holds an A vowel to stress the expression throughout the wave. The visual wave sheet uses a resting vowel. Measurements use the assembled render mesh and its live index, which can differ from the full unmasked body. The maximum weight sum residual was below 0.00000006 on both assemblies. Neither these bounds nor the neutral face comparison imply visual approval of motion. The front views still warrant a clearance review at Alex's sleeve and where Anya's fingers overlap her side lock.
