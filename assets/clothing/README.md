# Alex crew-neck T-shirt

`male/crew_tee.glb` is a standalone skinned garment for Alex's five male presets.
Equip `alex_crew_tee` in `upperClothing`. It carries its own humanoid_v1 bind
skeleton for standalone import. The assembler binds the garment to the body
bones and drops the duplicate rig before character export.

Alex's original body omits the skin beneath the shirt. Use a full-coverage
replacement top when swapping the garment. Loading an older Alex configuration
with an empty upper slot automatically equips this shirt.

The mesh uses vertex colors, the existing matte material and six body morphs.
The shoulder and armpit share vertices with the torso. Both cuff returns follow
the corresponding upper arm rigidly to keep their openings stable.

## Rebuild and test

Set `CHARACTER_LIBRARY_DIR` to the local character-library checkout containing
`Alex/exports/InPlace.glb` and `Alex/character/hair/Hair0.glb`. Run from the workspace root.

```sh
node scripts/import-character-library-bodies.mjs --male-only
pnpm -r --filter './packages/*' build
node scripts/validate-tee.mjs
pnpm test
```

The validator also accepts an explicit path to InPlace.glb. It samples the
source Idle, Walk_Forward and Run_Forward clips and scripted raises, crouches,
twists and bilateral reaches. It tests skinned triangles for intersections
with other shirt triangles, nearby exposed skin and shorts. These discrete
samples do not cover every possible animation or custom slider combination.

## Ivory vest & green tie

Select **Upper Clothing → Male shirts → Ivory vest & green tie** or equip
`alex_academy_shirt`. The white shirt, collar, tie, and vest form one skinned
garment. Its folds are sculpted in bind space and deform with the rig and
body morphs. There is no cloth simulation.

To rebuild just this asset, set `CHARACTER_LIBRARY_DIR` as above and run
`node scripts/import-character-library-bodies.mjs --academy-only`.

Regenerate the transparent picker icon and six standalone views directly from the GLB with
`node scripts/render-academy-shirt.mjs assets/clothing/male/academy_shirt_standalone.png`.
