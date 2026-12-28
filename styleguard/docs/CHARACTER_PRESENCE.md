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
