# Shirt

Inherit the [Morphora guide](../../instructions.md). Use the six-view white crew shirt reference for the male base. A straight relaxed torso, gently sloping shoulders, short fitted sleeves and a level hem define this cut. Preserve the source face, hair, skin, rig, proportions and animation.

## Standalone shirt

| Region | Construction | Failure and inspection |
|---|---|---|
| Shoulder | Follow the neck base through the clavicle toward the upper arm. Allow a small, even gap rather than a second deltoid. | A shelf or inflated cap usually reads first in the front and back silhouettes. Compare shoulder cross sections against verified skin. Label padded or deliberately dropped seams. |
| Sleeve | Use rounded sections aligned to the local upper arm. Ease from the cap toward a cuff with consistent thickness. Model the inside return along the rim. | Check both profiles for a flat wedge or rigid tube. Look up each cuff with culling enabled, then rotate the arm. Check oval shape and local clearance around its circumference. |
| Armpit | Join the torso and sleeve in a continuous armhole. Route loops around the opening and spread changes in density away from the main bend. | In wireframe look for gaps, overlapping shells and long thin triangles. Inspect arm-down, mid-raise, maximum raise and return for pinches, inversion, stretch and collapse. |
| Crew neck | Place a smooth symmetrical ring around the neck base, lower in front. Give the rib a narrow return and orient its normals consistently. | Check the center line and both three-quarter views. Inspect inside the ring for doubled faces and neck contact during head turn. |
| Torso and hem | Carry modest ease through the chest and waist to the upper hip. Continue the back panel and fold the hem inward. Keep shorts separate. | Compare front, side and back widths. Check the waistband throughout a crouch and twist. Do not infer clearance from missing torso skin. |

## Drape and finish

Let gravity pull broad folds down from support points. Tension flattens the span between an elevated arm and opposite side. Compression gathers on the shortening side of a twist. Check where each fold starts, its direction and taper, and whether it releases in neutral. Remove random high-frequency ridges. Use restrained matte white fabric and smooth stylized shading. Inspect neutral geometry beside the production render to separate normal defects from shading. Preserve seams and deliberately open boundaries.

## Fitted wearable

Transfer chest and spine motion through the torso. Blend clavicle, upper arm and chest over several loops around the armhole. Normalize influences and test intermediate values of the six named body morphs. Review left and right independently. Use a localized corrective target when a repeatable pose collapses a section. A fitted tee normally needs skeletal deformation only.

Export a separate `upper-clothing` GLB and same-stem sidecar. Keep the provisional 6,000 triangle and four material budgets. Run the [motion pass](../../docs/MOTION.md) on every declared preset and repeat renders with `--reference` for each. Review idle, walk, run, arm raise, crouch, torso rotation and combat stance. Record preset, clip time, affected triangles and visible outcome. Recheck the garment under outer layers. Re-export and revalidate any correction.
