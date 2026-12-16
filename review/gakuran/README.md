# Gakuran with white shirt

Local male_lean wardrobe preview. The supplied Gakuran design sets the long sleeves, stand collar and curved hem in place of the generic crew tee cut in shirt.md. The shirt front, collar lining, cuffs and tail belong to the jacket mesh. Both layers come off together. The sleeves share armholes with the torso. The garment uses 5,536 triangles, one matte vertex-color material, 62 joints and skeletal deformation. There is no cloth solver or independently simulated flap.

The original mesh uses the Alex rig from Arxana04/character-library under MIT. See the same-stem JSON metadata for each GLB. The six-view product sheet and icon use the original garment. The editor uses a refit with an extra neckThickness target. Compare worn.png and v2-worn.png.

## Checks

- [StyleGuard report](reports/gakuran.glb-360f2d81547e/report.json) covers the original male_lean reference only. Technical checks passed. Review remains open. No exposed skin or shorts intersections at rest. The missing torso surface limits the original clearance check.
- All 105 motion samples flagged self-contact, which includes modeled details and layers. 26 samples flagged skin contact and 25 flagged shorts contact. The report includes triangle IDs and times. Peak edge ratios for left underarm triangle 1593 reached 7.483 during Jump at 0.545 s and 6.847 during Combat stance at 0.5 s. Right underarm triangle 2586 reached 8.948 during Arm raise at 0.5 s.
- Local fit.json and v2-fit.json record 135 samples per rig with charcoal trousers. Both cleared rest and removal/replacement. Extreme morphs and motions still cause intersections. The v2 check uses the local preview meshes with the same skeleton and six shared body targets. It is separate from the pinned StyleGuard reference.
- In the pose sheets the sleeves stay joined during a raise, with tension at the underarms. The motion sheets show hem lift and a projecting white tail during a long stride. Check the collar at short neck settings. Additional outer garments were not verified.
- The GLB export and reload checks preserved the mesh, color, skeleton and morphs. The editor test selected the wardrobe tile and switched back to the crew tee.

## Rebuilding

Run scripts/gakuran.mjs with Node, then scripts/alex/gakuran.py with Python and the Alex v2 build inputs. Use scripts/render-gakuran.mjs for product renders. Set CREATOR_URL to the running dev server and CHARACTER_LIBRARY_DIR to the Alex library parent. Run scripts/check-gakuran.mjs and scripts/validate-gakuran.mjs with Node, once each without flags and again with --v2. The local v2 mesh validator reads the installed preview copy in review/alex-v2/creator-dev. Keep it synchronized with gakuran_v2.glb.
