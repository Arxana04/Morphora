# Anatomy and clipping checks

StyleGuard 0.7 adds [modeled fitting geometry](FITTING.md) and runs anatomy and compatibility rules on each declared preset. The [catalog](../reference-assets/base-bodies/catalog.json) pins Alex and Anya and defines five presets per rig. A missing or changed reference blocks technical acceptance. The inspector evaluates the selected default scene with world transforms, inverse binds, skin weights, six named body morphs and preset bone proportions. Rigid parts use the declared socket. The coordinate system uses +Y up, +Z forward and +X on the character's left. Fit distances use bind-space millimetres before uniform display-height scaling. The older bounding-box landmark check reports metres.

## Inspect a fit

Open **Reference fit** and select a preset in **Reference comparison**. **Fit inspection** overlays mint landmarks and red sampled contacts. The markers remain visible through the model so rotate it to judge depth. The summary gives triangle-pair counts by surface and estimated body region. Expand a check for coordinates, tolerances, triangle IDs and corrective guidance. Exported JSON covers every tested preset. The twelve unmarked production and geometry captures refer to the selected preset only.

For a positive control, upload both files in [fixtures/fit](../fixtures/fit). Run the same test from the styleguard directory with the following commands.

```sh
node fixtures/generate.mjs
./bin.mjs render fixtures/fit/intersecting.glb --report reports
./bin.mjs render fixtures/valid/crew.glb --reference male_muscular --report reports
```

The control keeps the original rig, narrows the sleeves and pushes the hem into the shorts. On male_lean it produces 33 exposed-skin triangle pairs and 219 shorts pairs. The unchanged demonstration shirt exercises all five male presets.

## Reading measurements

- **Clothing** uses shoulder or hip joint proximity and four horizontal rays from each applicable chest, spine or hip landmark. Negative fabric-minus-skin gaps indicate possible penetration. Missing skin skips the corresponding clearance. The opening scan welds coordinates on a 0.01 mm grid for UV seams and follows simple boundary cycles. It retains the largest sixteen rims above 10 mm mean radius. The center of the morphed limb section at rim height takes priority over the skeletal axis. Both offsets are recorded where available. Closed hems, branched edges, cutouts and asymmetric designs need visual inspection.
- **Hair and facial parts** use head dimensions, up and forward axes, projected eye landmarks, scalp rays and frontal hairline samples. Scalp proximity and socket distance estimate attachment. They cannot identify the root of every strand. Rigid orientation uses the mesh transform in socket space. Baked rotations still require review. Sampled vertices surrounded on both horizontal axes and deeper than 8 mm trigger head or neck warnings. Open skin limits the reliability of this estimate.
- **Footwear** checks each side separately against ankle, heel, toe and ground targets. Sole tilt uses the height difference between forefoot and rear support points. Raised heels, platforms and single shoes may need review. Joint-only targets are labeled when foot skin is absent.
- **Replacement bodies** compare height, shoulder span, hip span, torso length and eye spacing. Their surfaces are never superimposed on another body for collision scoring. **Rigid accessories** report distance to the declared socket.

## Contact evidence and limits

The BVH accelerates double-sided triangle tests against exposed skin, separate reference shorts for tops, and the asset itself. Self tests exclude pairs sharing a vertex position. Each pair counts once per scan. The report distinguishes affected triangles from pairs. Sample draw and triangle IDs are zero-based within the scanned surface lists, in original primitive triangle order. The second list contains only the relevant reference material or the asset for self checks. Body region labels approximate the nearest anatomical area. Counts include touching and intentional overlap. A surface completely inside another can have zero triangle crossings.

The [fit standard](../standards/anatomy.standard.json) contains initial review thresholds and work limits. Each scan stops at 1.5 million candidate tests and retains up to 48 spatially distributed samples. Incomplete counts are lower bounds. The inspector skips self checks above 75,000 triangles and limits hair sampling to 4,096 vertices. Thresholds are review aids pending calibration. Warnings allow rendering. Blocking errors prevent technical acceptance. A maintainer still reviews artistic intent.

Both current bodies omit continuous torso and pelvic skin beneath their outfits. Anya also lacks separate foot skin and a separate shorts layer. Missing surfaces stay unverified even when exposed-skin checks pass. Body model files remain unchanged. These checks use the neutral pose. Enable [motion testing](MOTION.md) to inspect animated geometry and spring movement.

## Coverage inventory and openings in 2.1

Run `npm run --silent audit:references > coverage.json` inside StyleGuard. The command checks the pinned bytes, decodes actual skin primitives, applies all ten presets, tests the 26 canonical transforms for finite values and inventories named targets. Target names alone cannot demonstrate useful displacement or complete correspondence.

The shoulder check samples 25%, 50% and 75% of the segment from each shoulder joint to the upper-arm joint. From each station it casts front, back and upward rays against labeled skin. Hits farther than that segment's length are discarded. Distances are bind-space millimetres. Null means no local hit. Nine hits per side are necessary for this coverage screen. They cannot certify a closed surface or accurate tissue shape. The original Alex and Anya sources have a shirt across this region. Never infer skin from that shirt.

For an upper garment, the opening check welds coincident positions at the existing seam precision, walks simple boundary cycles and records circumference, center, mean radius and tilt. Tilt uses the area normal against the nearest arm segment, or vertical for a central ring. The collar uses the neck center. Sleeve boundaries disconnected from the collar and waist components require inspection, even when the offsets look good. Connected points alone do not demonstrate a sound seam. Closed cuffs, panel designs, intentional cutouts and detached sleeves still need visual review. The separate sleeve check reports candidate wall distances where a second surface is detectable.

The motion evidence records the worst stretching triangle and first collapsed triangle per sample when available. Use the draw index, triangle and vertex indices within that rendered primitive, along with the enclosing preset, clip and time. The stored marker is the triangle's first vertex. It is not a penetration-depth estimate.
