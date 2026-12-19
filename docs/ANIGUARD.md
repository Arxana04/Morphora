# AniGuard

## Try video motion

Open Studio, choose Alex V2 or Anya V2 and select **Animation → Choose video**.
Use a fixed camera and a single person facing the camera with hands and feet visible.
Choose a browser-decodable MP4, WebM or MOV video between 0.5 and 10 seconds. Start and finish on the ground.
Use the timeline to inspect the result, change outfits, or select **Clear** to discard the preview.

The first import loads the MediaPipe detector and a checksum-pinned Pose Landmarker Lite model from Google Storage.
Frames are decoded and processed locally. The video and estimated landmarks are not uploaded.
The temporary motion stays in memory until cleared or the editor closes. Project files and GLB exports do not include it.

## What is estimated

The browser samples 15 frames per second. Short gaps are interpolated by the mixer.
Tracking stops on unreliable limb landmarks or extended gaps.
The solver smooths limb directions, preserves target limb lengths and limits angular displacement.
Motion stays in place. The lower ankle sets hip height. If both ankles and hips rise between two contacts,
a flight estimate uses 9.81 m/s² for up to 0.75 seconds. Camera motion and perspective can fool this heuristic.
An ankle estimated within 2.5 cm of the floor moving horizontally faster than 0.5 m/s across adjacent samples
triggers a possible sliding warning. Walking in place can also trigger it.

Existing garment skinning and upper-body fit drivers run during playback. Inspect shoulders, cuffs, waist,
knees and hems from multiple views. This beta does not solve cloth collisions, enforce full anatomical
joint constraints, track fingers or reconstruct turns and hidden limbs.

## Developer checks

Run `pnpm install --frozen-lockfile` then `pnpm aniguard`. The AniGuard CI job runs the same tests.
Run `pnpm check` for repository-wide validation and `pnpm build && pnpm test:e2e` for browser coverage.

- The TypeScript source checker looks for elapsed time and speed in the two Studio mixer update calls.
  Update its explicit entry points if the mixers move. It checks syntax, not mathematical equivalence.
- Motion tracks must bind to a known target. Only quaternion rotations and hip translation are accepted.
  Keys need finite values, strictly increasing times and normalized rotations.
- The video tests cover moving landmarks, low visibility, joint preservation and airborne intervals.
- The fit tests include Anya wardrobe motion, upper-body adjustments and Neji's belt attachment on Run and Jump.

When adding clips, update the expected library and test the target rigs. Add a regression for each observed
failure using the actual garment and motion where possible. Keep original tracks immutable.
Check the frame before, during and after contact at normal and half speed. Record the body revision,
garment, camera, timestamp and screenshots. AniGuard complements StyleGuard's separate asset review.
