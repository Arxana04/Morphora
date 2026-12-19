# Morphora authoring guide

## When a request says “StyleGuard”

Apply the [Alex canonical inheritance standard](standards/ALEX_CANONICAL_INHERITANCE.md) alongside this guide and the relevant pages below. For a new character, run all 13 steps in section 12 and complete the [character review record](docs/CHARACTER_INHERITANCE.md). Use Alex as the male foundation and quality reference, or Anya or another approved compatible foundation as anatomy requires. Keep each character’s editable changes separate. For a single asset, apply the corresponding construction and integration checks on its intended foundation.

Alex v2 and Anya v2 follow the [Anime Rendering and Character Art Direction V2](instructions/anime-v2.md) and its [visual review profile](standards/anime-v2.standard.json). Compare each model with its soft-shaded baseline under identical lighting. Record a fresh artistic decision for each V2 review.

Legacy validation profile **morphora_anime_v1** · version **1.0.0** · [machine-readable policy](standards/profile.standard.json)

Start with this page, then the asset page, then the shared material, motion and physics guidance. Record intentional exceptions in the submission. The validator executes versioned rules. These pages explain design choices and human inspection.

For every new character, follow the [blink authoring and review guide](instructions/blink.md). Check both eyes before approving the body, face or head.

## Shared construction rules

1. **Read the reference.** Match silhouette, negative space, construction and light response in front, back, both profiles and both front three-quarter angles. An illustration can hide the back or distort scale. Annotate uncertain features and inspect the actual 3D model before deciding.
2. **Keep the character recognizable.** Preserve expressive eyes, coherent facial planes, tapered hair masses and smooth skin. Review the silhouette at avatar size and with a neutral material. A texture should never have to conceal a missing volume. Color, identity, asymmetry and unconventional cuts remain creative decisions.
3. **Author in real scale.** Work in metres. Export glTF with +Y up and the character facing +Z. Use the packaged [catalog](reference-assets/base-bodies/catalog.json) and [rig](standards/rig.standard.json). In Blender inspect transforms, bind matrices, normalized weights and named morphs after a round trip. Refit the item if its opening drifts. Never adapt the body to a garment.
4. **Build standalone, then equip.** Keep each mesh, UV set, material, identifier and revision separate. Inspect seams, outward normals and interiors with backface culling. Model coupled contact surfaces before using render masks. Compare every declared preset with all other layers present. A missing fitting region means unresolved clearance.
5. **Test the release copy.** Export a self-contained GLB or supported VRM and [matching JSON](docs/ASSET_SPECIFICATION.md). Preserve the previous revision. Run the command below on the exported bytes. Inspect warnings, skipped checks, contact samples and animation extrema. Repeat after every change. A technical pass still needs review.

```sh
node bin.mjs render path/to/asset.glb --motion --report reports
```

| Area | Detailed instructions |
|---|---|
| Anatomy | [Body](instructions/body.md) · [Face](instructions/face.md) · [Eyes and brows](instructions/eyes.md) · [Hair](instructions/hair.md) |
| Torso | [Female upper-body design and physics](instructions/clothing/female-upper-body.md) · [Shirt](instructions/clothing/shirt.md) · [Jacket](instructions/clothing/jacket.md) · [Hoodie](instructions/clothing/hoodie.md) · [Sweater](instructions/clothing/sweater.md) · [Vest](instructions/clothing/vest.md) |
| Lower and flowing | [Trousers](instructions/clothing/trousers.md) · [Skirt](instructions/clothing/skirt.md) · [Dress](instructions/clothing/dress.md) · [Cloak](instructions/clothing/cloak.md) |
| Details | [Footwear](instructions/footwear.md) · [Accessories](instructions/accessories.md) · [Stylized prop review](instructions/weapons.md) |
| Shared | [Materials](instructions/materials.md) · [Animation](instructions/animation.md) · [Physics](instructions/physics.md) |
