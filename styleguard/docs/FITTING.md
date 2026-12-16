# Fitting and garment inspection

StyleGuard 0.7 keeps the original render mesh, modeled fitting mesh and wearable separate. The same fitting shell serves as a collision proxy. The runtime never loads it as the visible character.

## Reproduce the checks

Run these commands inside `styleguard` with the locked dependencies installed. Use new output directories each time.

```sh
mkdir -p reports
npm run --silent audit:references -- reports/fitting-bodies > reports/coverage.json
npm run garment -- fit male_lean fixtures/valid/crew.glb reports/crew-fit --relax
npm run --silent garment -- stack male_lean fixtures/valid/crew.glb > reports/stack.json
npm run dev
```

The audit also runs without an output argument. A directory argument writes ten independent, rigged fitting GLBs. Use the chosen preset directly in a DCC tool. Bone offsets and morph values are baked once. Applying that preset again would double the adjustments.

The fitter reads a matching GLB and JSON pair. It writes a standalone variant, a single-preset sidecar with the next patch number and a separate inspection report. A variant retains its garment identity. Use a different release version when assigning distinct variants to the same asset in a registry. A successful write only means the preview is available for inspection. Check the outcome and the motion timeline. Official approval is separate.

## Source and uncertainty

Alex and Anya have no original anatomical surface beneath several clothes. The fitting generator uses canonical joint positions, preset body morph values, measured arm sections where available and authored cross sections for missing surfaces. The torso branches into two arms and two legs along shared edges. The shell has simplified hands, head and feet. It cannot replace face, finger, shoe interior or fine contact references. The hand envelope has extra hip clearance on wider builds. Use the original skin check wherever it is available.

The audit records closed, oppositely wound edges, connected components, degenerate faces, self contacts, volume, 18 shoulder probes and 12 circumferences per preset. Circumferences use 16 rays. A missing ray produces an unknown circumference. Units are millimetres before uniform height scaling. Closed topology establishes a usable inside and outside. It cannot establish the accuracy of a reconstructed dimension. A human comparison to the intended body shapes is still required. Mandatory original skin checks remain in the signing path.

## Fit intent

Older submissions use a regular cotton cut for provisional thresholds. Add the optional field below to the sidecar to change the intent. The example fold annotation identifies a triangle on a specific draw. Replace its indices and support description with actual authoring data or omit the array.

```json
{
  "fit": {
    "cut": "relaxed",
    "fabric": "cotton",
    "shoulders": "dropped",
    "sleeves": "straight",
    "layer": "primary",
    "folds": [
      {"draw": 0, "triangle": 42, "cause": "compression", "support": "Inside of the raised left arm"}
    ]
  }
}
```

- Cuts include compression, slim, regular, relaxed and oversized. The provisional targets in [the fitting standard](../standards/fitting.standard.json) affect local clearance and bend thresholds. Fabric options include cotton, linen, knit, denim and silk. These are inspection settings. They do not run a fabric simulation.
- Shoulders may be natural, dropped or padded. Sleeve intent may be straight, flared, puffed or none. The shoulder check compares surface slopes and gaps above both clavicles. True seam placement requires inspection in the six views. Cuff checks inspect axis, opening, length, flare and two radial sections. A nearby second hit is a possible inner wall. Single shells, missing rims and complex seams need review.
- Fold causes include gravity, tension, compression, drapery, contact and dynamic movement. The validator measures shared-edge angles, approximate depth, direction, connected neighbors, local depth variation, density and region. It compares annotations to crease triangles and ranks candidates by estimated depth. Split seams can interrupt connectivity. Use the region and triangle evidence alongside the sampled minimum and maximum edge ratios. Tessellation influences all these estimates. A ridge or an annotation cannot prove physical cause.
- Contact markers carry draw and triangle indices. The original skin, shorts and self-contact totals stay separate from modeled crossings. The dashboard reports both. An individual animation sample also records modeled intersections and the peak strain triangle per garment region. The original clip flags and the modeled contact count are separate measures.

## Preparation limits

The default fitter preserves artist weights. It takes each morphed vertex to the nearest fitting surface where extra ease is needed, transforms the correction back through its skin blend and smooths offsets across welded neighbors. Corrections are bounded and reduced if measured rest contacts, sampled depth or affected area increase. Inspect the output in motion even when all rest counts improve.

Use `--relax` to blend a smoothed influence field with the source weights. This needs floating point weights. Use `--transfer` separately for barycentric transfer from the modeled shell. Transfer can be unsuitable near a close neighboring surface. It stops if measured static contact worsens. Both modes normalize up to four canonical influences and compensate for the changed blend in the selected rest pose.

Preparation accepts plain skinned GLB with independent position accessors. Shared or instanced positions, extra weight sets, extension data, tangents and normal targets require preparation in the authoring application. The validator remains available for inspection without conversion. Never use a provisional correction to overwrite a standalone source.

## Layer stacks

Pass additional GLBs after the first garment to `stack`. Each sidecar needs a unique asset ID and must support the selected preset. The scanner orders the modeled body, inner clothing, primary clothing, outer clothing, armor and accessories. Input order resolves ties. Every pair and every layer's self contacts are tested, including distinct fastener draws. Inspect contact markers for the exact intersecting parts. Up to seven garments are supported in a stack. Static stack checks do not simulate several garments in motion together.

BVH triangle crossings and sampled closest distances provide separate evidence. Closed, connected, consistently oriented layers with a complete clean self scan allow ray parity for containment. Open garments report unsigned distances. For closed draws, sampled triangle centers more than 0.4 mm inside contribute to estimated affected area. Estimates use strided sampling on large draws. A near contact or crossing needs inspection for intentional overlap. Small features can fall between samples.

## Visibility masks

Run `npm run --silent garment -- mask PRESET garment.glb` only after checking the unmasked asset. The builder repeats static and motion validation and refuses missing or unsuccessful required scans. It excludes nonopaque garments. Each candidate skin triangle must fit, with a margin, inside one projected outward-facing cloth triangle in neutral and every sampled pose. This conservative rule leaves extra skin visible across panel boundaries and preserves openings. Unseen poses still need testing.

The assembler accepts a trusted preparation result via `applyBodyMask(slot, mask, verifiedHashes)`. The host must verify both loaded assets independently and keep the mask alongside its trusted preparation evidence. Never take a contributor's mask or its claimed digests as proof. The API validates preset, version, hashes and triangle ranges, unions per-slot masks on cloned geometry, restores the original index on removal and clears masks on shape changes. Custom morphs need new evidence. Masks are opt-in. The stock shirt remains unmasked. Export and validate the full unmasked asset for reuse.
