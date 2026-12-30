# Face and head

Inherit the [Morphora guide](../instructions.md).

## Construction

Shape simplified cheek, brow, nose and jaw planes around individually recorded landmarks. Align the head seam to the neck ring.

## Common failure

Check the profile for a projecting mouth cavity, split normals and gaps. Preserve deliberate facial asymmetry.

## Verification

Cycle blink, speech, smile, frown and jaw opening. Inspect lip closure and eyelid contact at intermediate influences. Mark absent targets untested.

## Expression review

Use Alex V2 as the quality benchmark. Compare identity with **the same character's customized neutral**. Keep the original head revision, portrait, eye style, mouth width and proportions throughout the take. Use the checklist in [the face standard](../standards/face.standard.json).

1. Run `pnpm aniguard`. Inspect the expression, time, region and cause of every finding. Review rest-shell intersections separately from new intersections during motion. A painted feature has no independent contact surface. Verify those features in the rendered portrait.
2. From the repository root run `pnpm build:packages`, then `FFMPEG=/path/to/ffmpeg node styleguard/presence/expression-render.mjs`. This uses the Creator assembler and emits the expression matrix, six-view sheets and transition clips under `styleguard/presence/evidence/expressions`. Capture the baseline with the same camera, body, lighting and design before modifying a rig.
3. Compare neutral and restored frames. Review each expression across the [feature cases](../presence/face-cases.json) at the specified levels. Check both profiles for jaw and neck continuity, both three-quarter views for lid and corner contact, and close-ups for brow clearance, lashes, tooth exposure, lip inversion and unintended changes to the iris. Reject unreadable emotion, distorted proportions, dislocated or inflated features and unexpected motion during live edits.
4. Require a fresh human review for each body and head revision. Include the six views, before and after pairs, transition video and numerical report. Record missing models or views as **unverified**. Mesh checks alone cannot approve visual quality.
