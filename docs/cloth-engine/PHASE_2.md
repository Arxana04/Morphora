# Phase 2 · garment attachment preview

The first fitting API accepts one independent garment evaluated in the same rest frame as its reference body. Inputs use metres, +Y up and the **body's** floor origin. Keep the garment's own indices, weights, UVs and materials. Do not ground it independently. The output is a new position buffer for inspection.

```ts
import { bindGarment, revision } from '@character-studio/cloth-engine';

const binding = bindGarment(reference, {
  id: garment.id,
  assetRevision: garment.version,
  bodyShape: revision(reference).shape,
  positions: garment.restPositions,
  regions: ['chest', 'waist', 'pelvis', 'LeftShoulder', 'RightShoulder',
            'LeftUpperArm', 'RightUpperArm'],
  maxDistanceM: 0.12,
});
const preview = binding.preview(edited, revision(edited).shape);
```

Compute and retain the expected revision when requesting a fit. Compare it with the current character before displaying the result. Rebind if the garment, allowed regions, distance or reference body changes. Run the full contact scans away from pointer events.

Each link stores the closest triangle, barycentric coordinates and the garment offset along two surface directions and the normal. The preview rotates that offset with the triangle. A rejected nearest face leaves the garment vertex in place. The returned unresolved indices include rejected regions, excessive distances, detected source or target defects and reversed normals. This avoids silently pulling distant cloth across an armpit. Unsigned V2 distances cannot reliably prove the garment is outside the body.

The analytic test rotates a panel by 45 degrees and checks its 20 mm clearance, an outlier, stale revisions and topology mismatch. The V2 tests use the actual modular crew tees on Slim Alex and Petite Anya and a +10 mm waist-width edit. They verify movement, independent buffers and unsigned collision status.

This API is a local experiment. The Creator's existing garment tools are unchanged. It does not resolve interpenetration, constrain seams or fabric strain, simulate motion, rebind skin weights or certify a garment. Those checks must precede use as a production fit.

| Reference tee | Vertices | Initially linked | Unresolved after edit |
|---|---:|---:|---:|
| Alex Slim | 880 | 722 | 162 |
| Anya Petite | 934 | 806 | 131 |

Counts include every vertex in the loaded position buffer. The unresolved count includes initially unlinked vertices. Reproduce with the profile export command in [validation](VALIDATION.md). Each tested tee writes a separate text summary beside the profiles.
