# Charcoal plaid overshirt · local preview

The reference is interpreted as relaxed cotton flannel over a white jersey insert. Both layers equip as one removable asset. The sleeves share armhole and shoulder vertices with the torso. The checks follow a common chest grid before wrapping around the forearm. The folded collar, plackets, buttons, chest pocket, back yoke, curved hem, gathered sleeves and open cuffs use geometry and vertex shading. The inner construction is inferred. The front hem sits higher than the reference for hip movement and the cuffs follow Alex's wrist length. The thumbnail uses a slightly open arm pose.

The standalone GLB and the copy in assets/clothing/male are identical. The Alex humanoid_v1 rig comes from [character-library](https://github.com/Arxana04/character-library) under MIT. Geometry and the plaid map were generated locally from the supplied design. The asset uses 5,616 triangles, one matte material, a 1024-square embedded map, 62 joints and six body morphs. The sleeves blend upper and lower arm weights around the elbow, with shoulder and clavicle blending at the armhole. Morph displacement fades near the collar. Folds are modeled and skinned. There is no cloth simulation. No edits to source clips or the body.

## Fit and review

Only male_lean is enabled. At 1,152 mm bind height the left sleeve section measures 345 mm around versus 220 mm of skin. The cuff at 858 mm measures 261 mm versus 146 mm. These are horizontal section lengths. The source omits torso skin, so chest and waist clearance cannot be confirmed.

- [Creator fit checks](fit.json) cover 135 samples. 118 were clear of detected skin and shorts contacts. Ten sprint samples, six jump samples and the minimum arm length had contacts. Removal and re-equipping preserved the skin mesh.
- [StyleGuard](reports/charcoal.glb-4502c388c790/report.txt) passed technical validation. Rest skin and shorts checks were clear. Of 105 motion samples, 15 had skin contacts, one had shorts contact, 56 triggered stretch and 24 triggered collapse. All 105 flagged self-contact, which can include layered details. The largest edge ratio was 9.349. These require review before release. No maintainer approval is implied.
- [Export check](export.json) verified the creator GLB loaded again with indexed geometry, texture, skeleton and morphs. [Reimport render](roundtrip.png). The live three-column picker was checked for equipping, switching back and changing to male_athletic, which restores the default tee.
- [Standalone](standalone.png) · [Worn](worn.png) · [Details](details.png) · [Motion](motion.png) · [Picker](wardrobe.png)

## Reproduce

Build workspace packages, run the creator on localhost port 5173 and set CHARACTER_LIBRARY_DIR to the library directory containing Alex/exports/InPlace.glb. From the repository root run

```sh
node scripts/charcoal.mjs
node scripts/render-charcoal.mjs review/charcoal/standalone.png
node scripts/check-charcoal.mjs
node scripts/validate-charcoal.mjs
cd styleguard
node bin.mjs validate ../review/charcoal/charcoal.glb --metadata ../review/charcoal/charcoal.json --category upper-clothing --motion --report ../review/charcoal/reports
node bin.mjs render ../review/charcoal/charcoal.glb --metadata ../review/charcoal/charcoal.json --reference male_lean --views six --motion --report ../review/charcoal/reports
```
