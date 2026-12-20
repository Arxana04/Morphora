# Rob Lucci Hybrid V2 review

[Open Studio](http://localhost:5174/?character=rob_lucci_hybrid_v2#/studio) or select Anime models → One Piece V1 → CP9 → Rob Lucci → Hybrid V2. The form is in review. Edits use the model digest as a separate local save key. Changing the project and rebuilding creates a new revision.

## Integration and reproduction

Integrate feat/beast-hybrid-v1 through cfb65ca before feat/rob-lucci-hybrid-v2. The latter adds the CP9 form and preview pin. Keep the Beast body and both CP9 submissions at the digests recorded in project.json and baseline.json. Alex V2 supplies the inherited humanoid conventions through Beast. The foundation has no feline features or tail.

Run from the repository root with workspace dependencies, Chromium, Python with numpy, scipy, trimesh and imageio_ffmpeg, and Node installed.

```sh
pnpm build:packages
python3 scripts/lucci/audit.py
python3 scripts/lucci/build.py
node scripts/pin-preview-assets.mjs
node scripts/lucci/check.mjs
node scripts/lucci/review.mjs
```

Edit project.json to change the build. The generator applies the named morphs, builds skin and clothing separately, uses ClothEngine for garment clearance and evaluates the skinned feet for root corrections. The recipe maps logical components to named nodes of one GLB. Head swaps require replacing the feline module at authoring time. Studio provides removable suit, mane, hat, ruff, tail and claws. Hiding the tail retains its joints. Building with tail disabled omits the extension. Sprint uses a faster run cycle. Secondary tail motion is keyed.

## Comparison

The original human has 9 meshes and 9,755 vertices. Leopard has 7 meshes and 10,809 vertices. Their original GLBs remain recoverable in submissions/cp9. The new 38 meshes and 121,670 vertices share an 80-joint rig including 12 tail joints. The supplied six-angle sheet guided the new profiles, surface pigmentation and formal outfit. The front has the broad shoulder taper, white collar, black lapels and spotted extremities. The mane has fewer overlapping locks than the sheet, the collar looks more regular and the muzzle is rounder. Facial acting, continuous body clearance, tail-to-leg contact, shoulder folds under extreme poses and full Anime V2 artistic approval remain unverified.

[Full body](full.png) · [Face](face.png) · [Construction](construction.png) · [Turntable](turntable.mp4) · [Motion](motion.mp4)

The technical render uses fixed studio lights. Both strips follow the Beast profile angle order. Construction shows unclothed skin, suit, clay, wireframe, skin weights and skeleton in reading order. Motion samples idle, walk, run, sprint, crouch, jump and land. The GLB includes an underlying skin layer that Studio hides while dressed.

## Validation

[Measured release candidate](styleguard.json) records the exact GLB hash, rig checks, displacement probes and 48 samples per clip. No negative sampled ground heights. The collar and lower hem span neck and proximal thigh regions and the trouser cuffs reach the hocks. The ClothEngine chest-depth preview at 0.95 resolves 3,993 jacket and 2,829 trouser vertices. This checks vertex correspondence. It cannot certify continuous triangle clearance or live cloth simulation.

Build and typecheck passed. All 26 browser tests passed using Chromium Metal after fixing a playback reset on legacy form changes. Both CP9 tests passed again after the final contact bake. The initial unit run hit the Anya sculpt timing limit under load. All three sculpt tests passed in isolation and all 195 unit tests passed on the serial rerun.

StyleGuard returned 66 passes and four failures. The Alex and Anya evidence expects shader digest 0f3203ea… while apps/creator/src/runtime/anime.ts at the inherited revision hashes to 1a8fd66a…. No shader or signed evidence was changed. Hybrid approval is pending.
