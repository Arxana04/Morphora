# Rob Lucci Hybrid V2 visual revision 2.2

[Open Studio](http://localhost:5174/?character=rob_lucci_hybrid_v2#/studio) or select Anime models → One Piece V1 → CP9 → Rob Lucci → Hybrid V2. The form is in review. Edits use the model digest as a separate local save key. Changing the project and rebuilding creates a new revision.

## Integration and reproduction

Integrate feat/beast-hybrid-v1 through cfb65ca before feat/rob-lucci-hybrid-v2. The latter adds the CP9 form and preview pin. Apply fix/lucci-hybrid-visual last. The original assembly, recipe and editable project are in previous/. To restore the complete original editor and its digest-keyed saves, use backup/lucci-v2-before-visual-pass at 6366eb5 in a separate worktree. Keep the Beast body and both CP9 submissions at the digests recorded in project.json and baseline.json. Alex V2 supplies the inherited humanoid conventions through Beast. The foundation has no feline features or tail.

Run from the repository root with workspace dependencies, Chromium, Python with numpy, scipy, trimesh and imageio_ffmpeg, and Node installed.

```sh
pnpm build:packages
python3 styleguard/beast.py
python3 scripts/lucci/audit.py
python3 scripts/lucci/build.py
node scripts/pin-preview-assets.mjs
node scripts/lucci/check.mjs
node scripts/lucci/review.mjs
```

Edit project.json to change the build. The generator applies the named morphs, builds skin and clothing separately, uses ClothEngine for garment clearance and evaluates the skinned feet for root corrections. The recipe maps logical components to named nodes of one GLB. Head swaps require replacing the feline module at authoring time. Studio provides removable suit, mane, hat, ruff, tail and claws. Hiding the tail retains its joints. Building with tail disabled omits the extension. Sprint uses a faster run cycle. Secondary tail motion is keyed.

## Comparison

The original human has 9 meshes and 9,755 vertices. Leopard has 7 meshes and 10,809 vertices. Their original GLBs remain recoverable in submissions/cp9. This revision edits the original procedural assembly. The 39 mesh nodes use the original 80 joints plus ten child pivots for the claws. The body asset, head module boundary, hat, mane and tail chain are preserved.

Revision 2.2 adds a fixed snarl with swept orbital rims, vertical pupils, nose folds, whisker pores and exposed upper fangs. Teeth follow the skull and the lower lip follows the jaw. The rest of the model retains the vertex attributes from d5184e9.

The front view shows a narrower, irregular ruff with overlapping pointed masses. The profile shows the longer muzzle, deeper chest and raised heel silhouette. The leg sculpt changes the shape around the existing hock and metatarsal pivots. The original Lucci assembly used vertex pigment without a texture atlas. Broken rings and spots are baked in rest space so pigment follows the same vertices as the skin. No UVs on the shared Beast asset were edited. Skin deformation can still change local spot shape.

[Full body](full.png) · [Face](face.png) · [Construction](construction.png) · [Turntable](turntable.mp4) · [Motion](motion.mp4)

The technical render uses fixed studio lights. Both strips follow the Beast profile angle order. Construction shows unclothed skin, suit, clay, wireframe, skin weights and skeleton in reading order. Motion samples idle, walk, run, sprint, grip, crouch, jump and land. The GLB includes an underlying skin layer that Studio hides while dressed.

## Validation

[Measured candidate](styleguard.json) records digest, measurements, motion samples and joint displacement. Compare the two body sections using the same height bands and the same inner skin. The suit fit check measures vertex correspondence on jacket and trouser shells. Continuous collision clearance, grip around an object, visible pigment stretch during extreme poses, Blender round-trip and independent artistic approval remain unverified.

### StyleGuard failures recorded in 2.1

The repository suite passed 66 tests and failed four. Alex face evidence and Anya Anime V2 evidence both failed shader binding. The protected inventory checks also failed separately for Alex face and Anya Anime V2. The expected shader digest begins 0f3203ea and the reviewed apps/creator/src/runtime/anime.ts digest began 1a8fd66a. No signed evidence was changed.

### Candidate results

The standalone Beast foundation preflight passed all 21 checks. The assembled hybrid passed the separate Lucci checks. Chest depth increased from 53.07 to 63.21 cm and projection increased by 8.48 cm. Waist width and depth stayed at 42.78 and 32.38 cm. The evaluated jacket bound 3,918 vertices and trousers bound 2,856, with zero unresolved. All ten claw pivots moved their respective geometry. Maximum per-claw displacement in Grip ranged from 9.0 to 13.1 cm. No negative sampled floor height occurred across 48 poses for each of eight clips, including Walk, Run and Crouch.

Build and typecheck passed. All 26 browser tests passed using Chromium Metal. The serial unit suite passed.
