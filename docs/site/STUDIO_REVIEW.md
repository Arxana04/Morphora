# Studio review

## Scope

| Surface | Checks |
| --- | --- |
| Landing | Hero and navigation, section anchors, reduced motion, keyboard gallery controls, footer links |
| Studio home | 909 × 711 light and dark layouts, phone layout, both human heads in the banner, distinct art for each destination |
| Human editor | Name and action spacing, light canvas and preset contrast, scrollable camera tools, trousers icon, garment preview labels, narrow layout |
| Anime editor | Per-character saved appearance, theme changes, camera reset, wireframe, animation switching and the original Classic library |

The artwork on Saved projects illustrates a collection of original characters. It does not represent files stored on the device. The human banner uses the two reference renders and illustrative editing controls.

## Wardrobe previews

Both Alex v2 and Anya v2 have five added tops and five added bottoms. The styles share art direction across the two bodies. They use separate fitted sources, joint weights and morph channels.

| Style | Garment | Distinguishing details |
| --- | --- | --- |
| Relay | Tee | Court jersey, contrast sleeves, number seven |
| Sunrise | Tee | Asymmetric wrap print, sun disc, gold double piping |
| Circuit | Hooded top | Teal shoulders, zipper stripe, orange patch |
| Plum blossom | Hoodie | Plum fleece, pink blossoms and ribbed hem |
| Mariner | Tee | Navy sailor collar print and red necktie |
| Track | Shorts | Aquamarine panels and angled piping |
| Summit | Utility bottoms | Olive field fabric, pocket print and safety tabs |
| Indigo tide | Shorts | Indigo scallop print with wave border |
| Academy | Tartan bottoms | Burgundy checks with fine gold stripes |
| Night runner | Athletics bottoms | Violet panels, lime cuffs and thigh band |

The Alex utility, tartan and night styles use trousers. The Anya versions use extended shorts fitted above the knee. The pocket, zipper and collar details are surface designs. The source cuts are crew tees, hoodies, shorts and trousers. Designs use sports uniforms, geometric patterns and contrasting trim as references, including the [Demon Slayer](https://kimetsu.com/anime/character/) and [Jujutsu Kaisen](https://jujutsukaisen.jp/character/) costume galleries.

These files belong to the preview channel. They have no signed approval. The camera checks sample selected garments. They do not certify every combination, extreme morph or animated pose. Clothing edits stay in the matching V2 wardrobe. The dressed cast uses its own parts.

## Reproduction

Run `python3 scripts/studio-wardrobe.py` with NumPy and Pillow, then `node scripts/render-wardrobe.mjs` with Playwright Chromium, followed by `node scripts/pin-preview-assets.mjs`. Review the asset and preview digest changes. The unit checks in `tests/unit/studio-wardrobe.test.ts` verify the counts, target names, source buffers, joint bindings and distinct textures. Original authoring assets and the signed legacy inventory stay unchanged.

## Character selection and hair

Run `node scripts/studio-models.mjs` to build Orbit and the head-mounted Alex style. The windswept cut adapts Alex's existing hair with a [layered anime hair reference](https://www.animeoutline.com/how-to-draw-anime-male-hair-step-by-step/). Run `python3 scripts/academy-tailoring.py` with NumPy to build the 2.1 vest. The original 2.0 vest remains available to existing projects. Select the vest again in Tops to opt into the new fit.

Run `node scripts/render-studio-cards.mjs` with Playwright Chromium installed to reproduce the transparent character and hairstyle images. These are posed renders. Orbit has editable head and ear proportions, paw and head angles, five material colors and finish controls. Its own editor stores appearance locally. Export GLB saves the visible pose as a static model. Download GLB retrieves the original robot. The three procedural motion previews are only for the editor.

## Motion and ground checks

Anya v2 reuses independent copies of the five locomotion clips, with arm clearance for her shoulder spacing. Her motion is preview-only. The render shader hides interior skin and outlines beneath Anya’s visible clothes in Composite view. This is a visual approximation, separate from collision surfaces and the exported mesh. It does not change measurements or the approved geometry.

The Anya motion test assembles seven tops, six bottoms and both hair choices on the Slim preset. It samples five frames on each of the five clips, verifies rig bindings, checks the hood clearance setting for the twin tails, samples skinned positions and restores the pose. It does not measure all surface intersections or certify every body preset.

The cast and Orbit share a ground grid and a shadow receiver. The Naruto preview and picker use the same adjustment to the thigh, pouch and wrap weights. The original cast GLB remains unchanged.
