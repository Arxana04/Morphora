# Images to 3D

[Back to the plan](README.md)

## What we have

`apps/creator/src/photo` already finds the face, hair, clothes and colours, fits the character and scores it against
[fixed rules](../PHOTO_RULES.md). It stays as the fast route. It compares side views, but does not yet read
hands, weapons, tattoos, body scars and muscle lines.

## The method

```mermaid
flowchart LR
  A[Approved sheets] --> B[Cameras and masks]
  B --> C[Measurements]
  B --> D[Generated mesh, optional]
  C --> E[Parametric fit]
  D --> F
  E --> F[Template fit]
  F --> G[Clothes, hair, props]
  G --> H[Textures and fine detail]
  H --> I[Compare each region]
  I -->|not yet| F
  I -->|pass| J[Rig checks and export]
```

A generated mesh improves depth but is optional. The website and 16 GB Macs can build from measured outlines alone.

### 1. Cameras, masks and landmarks

- Solve one camera per picture. Turnarounds use near-orthographic cameras with a shared scale and floor.
- Split each picture into skin, hair, eyes, each garment, shoes, accessories and background.
- Find face, body, hand and foot landmarks. MediaPipe covers photos. Drawings need the existing ink reader plus a small
  detector trained on Morphora's own renders, where every landmark is known.
- Record which surface each camera can see. That map decides later what counts as measured and what is inferred.

### 2. Measurements

Widths come from front and back views and depths from the sides. For a body section with half-width *a* and half-depth
*b*, girth starts from Ramanujan's ellipse estimate:

```text
girth ≈ π · (3(a + b) − √((3a + b)(a + 3b)))
```

A learned correction for each body region replaces the ellipse once the benchmark exists, because a real waist or chest
is not an ellipse. Clothing gets an offset per garment, and loose clothing widens the reported range.

| Region | Measurements |
| --- | --- |
| **Whole body** | Height, head count, arm span, torso, leg and arm length, posture, shoulder tilt |
| **Head** | Skull width, depth and height, jaw width and angle, chin, cheek, forehead, ears |
| **Face** | Eye size, spacing, tilt and depth, lids, iris, brows, nose bridge, tip and wings, lips, philtrum |
| **Neck and shoulders** | Neck girth and length, trapezius slope, shoulder width and roundness, collarbone |
| **Chest and back** | Rib girth, chest girth at the fullest line, level below it, upper-chest slope, width, projection, spacing, height on torso, left and right difference, side fullness, back width, shoulder blades |
| **Waist and abdomen** | Waist girth and height, abdomen projection, navel height, muscle definition |
| **Hips and glutes** | Hip girth, width, projection, height of the fullest point, lower fold, side contour |
| **Arms** | Upper arm, elbow, forearm and wrist girth, muscle peak position |
| **Hands** | Hand length, palm width and thickness; for each of 5 fingers: length, base width, tip width; thumb angle, finger spread, nail length and shape, knuckle depth |
| **Legs** | Thigh girth at three heights, inner gap, knee width and depth, calf girth and peak height, ankle, leg alignment |
| **Feet** | Length, width, arch, toe shape, heel height when wearing shoes |
| **Surface** | Skin tone zones, moles, scars, tattoos, muscle lines, body hair |

Detailed chest, hip and glute fields are read for adults only.

Hands get their own close-ups because a hand in a full-body picture is usually too small to measure. If no close-up
exists, the hand uses the template scaled to the wrist and is marked *inferred*.

### 3. Generated mesh

| Engine | Licence | Role |
| --- | --- | --- |
| [Pixal3D](https://github.com/TencentARC/Pixal3D) | MIT. Its DINOv3 encoder has its own licence | **First choice.** Built to keep pixels aligned with the picture, and takes several views |
| [TRELLIS.2](https://github.com/microsoft/TRELLIS.2) | MIT | Second choice for large machines. Official build asks for a 24 GB NVIDIA card |
| [StdGEN](https://github.com/hyz317/StdGEN) | Apache-2.0 | Research option. Separates body, clothes and hair |
| [Hunyuan3D-2.1](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1) | Own licence, not valid in the EU, UK and South Korea | **Do not ship** |
| Any other tool | User's responsibility | Import a GLB |

[AssetFurnace](https://github.com/Bingeljell/image-to-3dlab) (Apache-2.0) already runs Pixal3D on Apple Silicon. Try it
as the worker before writing our own port.

### 4. Fit the clean template

This is the most important new component. The template keeps its vertices, edge loops, UVs, bones, fingers, eyelids and
mouth. Only its shape moves. The fit lowers this total error:

```text
E = w1·outline + w2·landmarks + w3·distance to generated mesh + w4·normals
  + w5·stiffness + w6·symmetry + w7·likely body shape + w8·protected loops
```

| Pass | What may move | Solver |
| --- | --- | --- |
| 1 | Height, bone lengths, measurements | Damped least squares on named parameters |
| 2 | A few hundred control points | As-rigid-as-possible graph, sparse solve |
| 3 | All vertices, stiffness lowered step by step | Non-rigid closest point fit with as-rigid-as-possible stiffness |
| 4 | Face and hands separately | Same, with dense landmarks and close-up cameras |

- Match a point only when distance, normal direction and body part all agree. This stops an arm sticking to the torso.
- Eyelids, lips, nostrils, fingertips, garment seams and joint loops are protected.
- Symmetry is a soft preference. A one-sided scar or hairstyle is kept.
- After each pass, reject flipped faces, self-intersection and stretched edges. Keep the template's rest shape fixed, or
  folds become permanent.
- Measure in both directions. [S6](results/README.md#s6-template-fitting) had a 1.7 mm median on hands with a wrong thumb.
- Rebuild joints from the new surface, then transfer weights and morphs. Test the result in the AniGuard poses.
- If the generated mesh disagrees with an approved picture, the picture wins.

### 5. Where each detail belongs

| Size on the character | Stored as |
| --- | --- |
| Changes the outline, or over 4 mm | Geometry |
| 0.5 to 4 mm: folds, tendons, seams | Displacement for hero quality, normal map for games |
| Under 0.5 mm: pores, weave | Tiling detail texture |
| Colour only: tattoos, makeup, print | Texture or decal |

These are starting values. Details with a clear shape and name (button, buckle, earring, strap) become separate parts.

### 6. Textures

Generators repaint what they see, so small text, eyes and logos drift. Put the real pixels back, following the approach
AssetFurnace calls Pixel Match:

1. Align each picture to the model: first the outline, then clear features such as eyes and trim.
2. For each texture pixel, keep views that see it, face it and are away from an edge.
3. Prefer the sharpest front-facing view, with approved close-ups first.
4. Blend seams in gradient space, and fill hidden areas from nearby texture of the same part.
5. Remove baked light. Anime art becomes base colour plus shade colour. Realistic art becomes base colour, roughness and
   normal.
6. Save a coverage map: real pixel, blended or invented.

### 7. Hair

Three routes write into one editable hair document.

| Route | Best for |
| --- | --- |
| Existing hair recipe and reconstruction | Fast editing, website |
| [HairDeck](https://github.com/hyz317/HairDeck) (Apache-2.0) | Anime hair from one picture: cards, UVs, colours and spring chains. It runs on Apple Silicon |
| Strands to cards | Realistic hair, in phase 6 |

HairDeck also needs SAM 3 and DINOv3, and each user must accept those licences. Its Mac guide describes a 96 GB machine,
so S4 must test smaller ones. After import, group cards into Morphora locks so length, volume, parting and colour stay
editable. The scalp and hairline fit is checked from six views.

### 8. Clothes, shoes, accessories and weapons

- Match a garment type first, then adjust length, ease, collar, sleeve, closure and trim. Keep each garment separate.
- For an unusual garment, wrap a clean garment template to the generated surface in the same way as the body.
- Create thickness, hems, inside faces and a body mask. Check clearance in the full pose set.
- Build hard props from the picture with [img2threejs](https://github.com/img2threejs/img2threejs) or a generated mesh,
  then simplify, name the parts and add a grip point.
- Asymmetry is preserved. Left and right always mean the character's own sides.

### 9. The improvement loop

The [andrew_dizenzo thread](https://x.com/andrew_dizenzo/status/2136147104963919957) went from a flat first try to a
close match by repeating one cycle: capture the model, make a target from the same camera, compare, fix. Its biggest
gains came from close-ups of the face at several angles, with nose, jaw and eyes named one by one.

```text
for region in [face, eyes, hair, torso, hands, legs, feet, clothes, props]:
    render the region from the cameras of its pictures
    score outline, landmarks, normals, colour and line work
    choose the largest error with a control that can fix it
    change only that control group
    keep the change if this region improves and no other region gets worse
stop when all rules pass, or two full rounds bring no gain
```

- The scorer runs locally and gives the same answer each time. An AI agent may suggest a fix, but never sets the score.
- Finish with a separate shadow and contrast pass, because it changes no geometry.
- Every accepted step can be undone. The user can lock a region they like.

## Anime and realistic tracks

| | Anime | Realistic |
| --- | --- | --- |
| Body | Existing Alex and Anya V2 families, then V3 | New template fitted to the range of [Anny](https://github.com/naver/anny) |
| Face | Drawn eyes, brows and mouth, clean planes | Continuous eyelids, separate eyeballs, teeth, tongue, 52 face shapes |
| Turn-based fixes | View-dependent nose, mouth and eye corrections | None |
| Skin | Cel shading, shade colours, outlines | Pores, subsurface light, roughness zones |
| Hair | Locks and cards | Cards from strands |
| Source of truth | The drawing | Photos, with lens correction |

[MHR](https://github.com/facebookresearch/MHR) (Apache-2.0) is the second choice for realistic bodies: 45 shape and
72 expression values, 7 levels of detail. Anny's optional SMPL-X parts are non-commercial and must not be installed.
[SAM 3D Body](https://github.com/facebookresearch/sam-3d-body) can give a first estimate from a photo and has its own
licence. Neither replaces the Morphora topology.

## Template V3

One topology for all new bodies, authored as quads.

| Part | Requirement |
| --- | --- |
| Body | About 30,000 triangles at main quality |
| Head | No poles made of tiny triangles. S6 showed that they flip during fitting |
| Hands | Four loops per finger joint, nails as separate faces, palm folds |
| Feet | Separate toes, with a simplified version inside shoes |
| Face | Closed loops for eyes and mouth, inner mouth, 52 face shapes |
| Shoulders, elbows, hips, knees | Loops and twist bones, with corrective shapes |
| Chest, glutes, thighs | Even spacing so tissue bends smoothly |
| UVs | Fixed layout shared by every character, so textures and tattoos move between them |

V1 and V2 bodies stay available for existing saves. V3 follows the full StyleGuard process.

## Proving it works

**Benchmark A: known answers.** Make 24 original characters in Morphora with random measurements, render the reference
sheets, and rebuild from the pictures alone. We know the true shape, so we can report millimetres for chest depth or
finger length. Include 12 anime and 12 realistic characters, loose and fitted clothes, and several ages.

**Benchmark B: real art.** At least 24 drawings and photos with written permission. People compare results side by side
without knowing which version made them.

| Measure | Target |
| --- | --- |
| Surface error, benchmark A | Median 5 mm, 95th percentile 15 mm |
| Height proportions | Within 1% |
| Chest, waist and hip girth, fitted clothes | Within 2 cm |
| Finger length with close-ups | Within 3 mm |
| Front, back and side outline | At least 95% overlap |
| Hidden error | Every inferred area marked, none reported as matched |
| Mesh | No open holes, flipped faces or invalid weights |
| Motion | Passes all AniGuard poses |
| Preference, benchmark B | Chosen over the current version in at least 80% of pairs |

Results are published for all characters, including failures.

## Editable photo hair

Read My Image in the editable workspace runs the photo reader in
`photo/photoCharacter.ts`. The legacy `patchFrom` path reduces hair to the
nearest cut and its controls. The earlier reference path kept explicit locks
but bypassed the construction planner and skipped rendered hair fitting.

The reader now keeps view-aligned silhouettes and flow measurements.
`reconstructPhotoHair` passes these to `reconstructHairFromViews`, which
supplies measured locks and bundles to `planHairConstruction` before proxy
refinement. The planner records regional sources, revisions and digests.
Only the normalized mask and observations are stored in the design. The
original photo is unnecessary for reload. Unseen roots and rear layers in
a single portrait are estimates. A front view cannot establish a hidden tie.
Choosing a preset explicitly still invokes the fast path.

Apply to My Character suppresses the legacy cut, clears the competing hair
slot and mounts the generated design through the existing assembler. It checks
the active mesh identifier. With refinement enabled, the camera compares
the rendered silhouette and visible ends, retaining edits only when the
overall hair error improves without losing front or available rear overlap.
The existing photo rules remain the acceptance test. Structural confidence
and proxy overlap are estimates, never approval.

The Hair panel can save, reopen, edit or remove the design. Regenerate from
reference is an explicit new solve from stored measurements with a new seed
and identity. A calibrated hull still requires the sheet workflow. The
character document is the editable source. Standard GLB carries the fitted
mesh and skeleton. Runtime hair response requires Morphora's hair driver,
bind data and collision updates in the host application.

Where an open jacket exposes a distinct inner colour, Outfit Design emits
separate skinned L1 and L2 garments. Hiding L2 recomputes skin coverage.
Footwear and bottoms have separate removal controls. The crown detector
currently supports paired amber lenses on Anya V2. It equips the compatible
registry accessory and records the hair dependency. The assembler recomputes
its resting contact on each hair rebuild and the head bone drives it in
motion. It does not simulate individual strands against the strap. General
hair ornaments and additional arbitrary clothing layers remain unverified.

### Reproducing the review

Run `pnpm build:packages` and `node scripts/hair-catalog.mjs` to regenerate
the measured profiles. Source assets are read only. Profile extraction checks
neutral template transfer and index counts. This does not certify asset fit.

After building the apps, set `HAIR_PROOF` to an existing empty directory and run
`pnpm test:e2e tests/e2e/photo-plan.spec.ts --project=app --workers=1`.
The test overlays each authored hair projection on a drawn portrait, uploads
only the front image under the same filename, applies it and downloads the
construction document and GLB. It compares head-local depth projections
of exported UniversalHair and original geometry using a shared spherical
occluder. Each comparison shows the original above the reconstruction in
front, right and rear order. The JSON scores measure intersection over union
of visible pixels. The novel drawing has no ground-truth mesh. A successful
interaction test does not establish a visual match.

### Single-portrait benchmark

These are offline pixel-reader measurements on the exported mesh. The
three columns report visible silhouette IoU as a percentage.

| Reference | Selected family | Front | Right | Rear |
|---|---|---:|---:|---:|
| Alex V2 | windswept | 58.6 | 76.0 | 74.9 |
| Iris | wolfcut | 66.5 | 58.2 | 73.9 |
| Gaby | custom | 66.3 | 54.2 | 75.4 |
| Luffy | shortSpiky | 62.4 | 70.3 | 76.9 |

These are draft reconstructions. The front view alone did not recover
Gaby's hidden tie. The fringe on Alex V2 differs from the authored sweep,
and Iris loses the separation of her long layers in profile. Multi-view
sheet fitting is a separate test. The six-view Gaby proxy measured
83.2%, 83.4%, 80.3%, 82.0%, 83.1% and 83.3% in sheet order.
The opposed front and rear masks disagree on 218 pixels under the fixed
calibration. Their weaker IoU is bounded above by 87.77% in that model.
