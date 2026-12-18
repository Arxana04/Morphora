# Alex V2 local anatomy review

review/alex-v2/creator-dev/male_base_v2.glb · 2.0.0 · SHA-256 `a433c7d4cc1d44f71d264cf131f8cecba9540049bfbb067839ab0ca76808481a`

review/alex-v2/cage.obj · SHA-256 `2e94f68f59b7f239fe967e8fdcad64e3a520aa80e359b8cf426db9d26be574a0`

The OBJ has 5232 vertices, 5230 polygons (5230 quads), 0 boundary edges and 0 edges with over two incident faces.

male_slim skin has 7509 vertices and 14769 triangles. Indexed boundaries total 235 across 4 components. Positional analysis finds 57 boundaries across 4 components at 1.714 µm grid spacing. 303 nonadjacent triangle pairs touch or intersect after excluding shared positions. Sign is uncertain. Full-resolution BVH deviation is zero by construction.

| Estimated region | Vertices | Boundary edges | Contact pairs |
|---|---:|---:|---:|
| neck | 280 | 7 | 31 |
| head | 2046 | 50 | 272 |
| LeftThigh | 381 | 0 | 0 |
| pelvis | 55 | 0 | 0 |
| RightThigh | 381 | 0 | 0 |
| LeftForearm | 708 | 0 | 0 |
| RightForearm | 708 | 0 | 0 |
| LeftUpperArm | 266 | 0 | 0 |
| waist | 134 | 0 | 0 |
| RightUpperArm | 266 | 0 | 0 |
| chest | 126 | 0 | 0 |
| LeftShoulder | 70 | 0 | 0 |
| RightShoulder | 70 | 0 | 0 |
| LeftCalf | 377 | 0 | 0 |
| LeftFoot | 632 | 0 | 0 |
| RightCalf | 377 | 0 | 0 |
| RightFoot | 632 | 0 | 0 |

## Anatomical readiness for male_slim

Local screening only. All garments require independent validation.

| Category | State | Missing | Flagged regions |
|---|---|---|---|
| T-shirt | REQUIRES_REVIEW | LeftArmholeReference, RightArmholeReference |  |
| Shirt | BLOCKED | LeftArmholeReference, RightArmholeReference | neck |
| Hoodie | BLOCKED | LeftArmholeReference, RightArmholeReference | neck |
| Jacket | REQUIRES_REVIEW | LeftArmholeReference, RightArmholeReference |  |
| Sweater | REQUIRES_REVIEW | LeftArmholeReference, RightArmholeReference |  |
| High-collar uniform | BLOCKED | LeftArmholeReference, RightArmholeReference | neck |
| Shorts | READY_WITH_WARNINGS |  |  |
| Trousers | READY_WITH_WARNINGS |  |  |
| Skirt | READY_WITH_WARNINGS |  |  |
| Dress | REQUIRES_REVIEW | LeftArmholeReference, RightArmholeReference |  |
| Gloves | READY_WITH_WARNINGS |  |  |
| Footwear | READY_WITH_WARNINGS |  |  |
| Accessories | BLOCKED |  | neck |

## Measurements

Lengths in mm. A dash means unavailable or ambiguous. Planes and anatomical endpoints are estimates. Arm span uses the authored pose.

| Metric | male_slim | male_lean | male_athletic | male_muscular | male_heavy |
|---|---:|---:|---:|---:|---:|
| height | 1606.5 | 1636.3 | 1684.4 | 1732.8 | 1713.3 |
| armSpan | 513.8 | 518.3 | 543.1 | 569.1 | 561.2 |
| headHeight | 214.5 | 215.4 | 221.7 | 227.1 | 225.5 |
| headRatio | 0.1335 | 0.1316 | 0.1316 | 0.1311 | 0.1316 |
| skeletalShoulderWidth | 355.5 | 356.9 | 367.4 | 376.4 | 373.7 |
| torsoLength | 483.9 | 492.9 | 507.4 | 527.2 | 516.1 |
| upperTorsoLength | 387.6 | 394.3 | 405.9 | 421.2 | 412.9 |
| lowerTorsoLength | 96.2 | 98.6 | 101.5 | 106.0 | 103.2 |
| neck | 270.5 | 271.5 | 283.3 | 295.0 | 297.2 |
| neckBase | 293.9 | 295.0 | 312.2 | 330.7 | 336.9 |
| upperChest | — | — | — | — | — |
| chest | 692.8 | 695.9 | 799.0 | 912.2 | 905.7 |
| chestWidth | 260.7 | 261.8 | 293.6 | 327.1 | 320.1 |
| chestDepth | 172.5 | 173.2 | 205.4 | 241.0 | 243.2 |
| chestHeight | 1191.6 | 1218.9 | 1254.7 | 1291.9 | 1276.2 |
| underChest | 668.1 | 671.2 | 765.5 | 870.8 | 880.6 |
| ribcage | 650.3 | 653.8 | 737.9 | 834.2 | 860.5 |
| cropped | 641.2 | 644.7 | 723.8 | 815.3 | 851.1 |
| upperAbdomen | 633.3 | 636.9 | 712.0 | 800.0 | 845.3 |
| aboveWaist | 620.9 | 623.8 | 692.3 | 773.8 | 835.7 |
| waist | 615.7 | 618.4 | 682.0 | 758.6 | 833.1 |
| waistWidth | 230.2 | 231.3 | 255.1 | 282.3 | 295.1 |
| waistDepth | 156.6 | 157.3 | 173.6 | 194.6 | 225.7 |
| waistHeight | 1031.8 | 1055.2 | 1086.3 | 1115.9 | 1104.9 |
| belowWaist | 645.9 | 647.5 | 702.4 | 767.4 | 844.0 |
| lowerAbdomen | 663.0 | 664.4 | 717.7 | 779.9 | 852.9 |
| highHip | 694.9 | 696.5 | 747.6 | 806.3 | 871.6 |
| midHip | 740.6 | 743.0 | 792.1 | 847.7 | 906.1 |
| fullHip | 769.0 | 772.1 | 819.5 | 872.9 | 924.9 |
| fullHipWidth | 288.8 | 290.0 | 304.3 | 318.9 | 324.9 |
| fullHipDepth | 193.9 | 194.7 | 210.2 | 228.8 | 253.8 |
| fullHipHeight | 883.6 | 903.4 | 930.0 | 952.6 | 946.0 |
| seat | 774.2 | 777.2 | 822.3 | 872.2 | 916.2 |
| waistToHip | 148.2 | 151.8 | 156.3 | 163.3 | 158.9 |
| LeftUpperArmLength | 262.3 | 268.7 | 276.6 | 283.4 | 281.4 |
| LeftForearmLength | 241.4 | 247.3 | 254.6 | 260.8 | 258.9 |
| LeftHandLength | 142.3 | 142.8 | 147.0 | 150.6 | 149.5 |
| LeftFootLength | 237.7 | 250.5 | 245.7 | 264.1 | 249.9 |
| LeftLegLength | 795.3 | 814.7 | 838.7 | 859.1 | 853.1 |
| LeftNeckToShoulder | 214.7 | 215.6 | 230.6 | 245.7 | 241.0 |
| LeftShoulderToWaist | 254.7 | 259.4 | 267.4 | 277.9 | 269.0 |
| LeftShoulderToHighHip | 344.0 | 351.2 | 362.5 | 378.4 | 368.1 |
| LeftShoulderToFullHip | 394.5 | 403.0 | 415.8 | 434.2 | 423.0 |
| LeftUpperArmGirth | 241.3 | 240.9 | 264.6 | 288.7 | 281.4 |
| LeftBicepsGirth | 235.2 | 236.7 | 263.0 | 290.3 | 282.1 |
| LeftElbowGirth | 190.3 | 191.7 | 212.8 | 234.7 | 228.1 |
| LeftForearmGirth | 200.4 | 200.1 | 219.9 | 240.4 | 234.2 |
| LeftWristGirth | 135.4 | 135.2 | 139.4 | 142.9 | 141.8 |
| LeftUpperThighGirth | 473.4 | 474.4 | 509.4 | 545.0 | 536.6 |
| LeftMidThighGirth | 438.5 | 437.9 | 475.5 | 514.0 | 503.0 |
| LeftAboveKneeGirth | 317.8 | 312.9 | 331.3 | 349.2 | 344.1 |
| LeftKneeGirth | 282.6 | 283.3 | 300.3 | 317.0 | 312.2 |
| LeftBelowKneeGirth | 276.6 | 279.6 | 301.2 | 323.1 | 316.8 |
| LeftCalfGirth | 328.1 | 328.2 | 356.4 | 385.3 | 377.1 |
| LeftMidCalfGirth | 292.5 | 290.4 | 311.3 | 332.3 | 326.3 |
| LeftAnkleGirth | 176.1 | 178.7 | 184.0 | 188.5 | 187.2 |
| LeftPalmGirth | 168.2 | 168.9 | 173.9 | 178.1 | 176.9 |
| LeftArmholeReference | — | — | — | — | — |
| LeftArmpitDepth | 63.0 | 64.1 | 66.0 | 69.5 | 67.1 |
| LeftForefootWidth | 87.6 | 88.5 | 90.5 | 93.3 | 92.1 |
| LeftHeelWidth | 63.1 | 62.0 | 65.2 | 65.4 | 66.3 |
| LeftInstep | 58.2 | 60.4 | 60.2 | 63.7 | 61.2 |
| LeftShoulderSlope | 25.8642 | 25.8882 | 24.7253 | 23.6600 | 24.2270 |
| LeftShoulderSeam | 205.5 | 206.3 | 220.6 | 235.0 | 229.8 |
| LeftSleeve | 532.4 | 542.5 | 559.0 | 573.6 | 569.2 |
| LeftBentSleeve | — | — | — | — | — |
| LeftOutseam | 892.8 | 906.8 | 938.9 | 964.8 | 962.4 |
| RightUpperArmLength | 262.3 | 268.7 | 276.6 | 283.4 | 281.4 |
| RightForearmLength | 241.4 | 247.3 | 254.6 | 260.8 | 258.9 |
| RightHandLength | 142.3 | 142.8 | 147.0 | 150.6 | 149.5 |
| RightFootLength | 237.7 | 250.5 | 245.7 | 264.1 | 249.9 |
| RightLegLength | 795.3 | 814.7 | 838.7 | 859.1 | 853.1 |
| RightNeckToShoulder | 214.7 | 215.6 | 230.6 | 245.7 | 241.0 |
| RightShoulderToWaist | 255.8 | 259.4 | 267.4 | 277.9 | 269.0 |
| RightShoulderToHighHip | 343.6 | 351.2 | 362.5 | 378.4 | 368.1 |
| RightShoulderToFullHip | 393.5 | 403.0 | 415.8 | 434.2 | 423.0 |
| RightUpperArmGirth | 241.3 | 240.9 | 264.6 | 288.7 | 281.4 |
| RightBicepsGirth | 235.2 | 236.7 | 263.0 | 290.3 | 282.1 |
| RightElbowGirth | 190.3 | 191.7 | 212.8 | 234.7 | 228.1 |
| RightForearmGirth | 200.4 | 200.1 | 219.9 | 240.4 | 234.2 |
| RightWristGirth | 135.4 | 135.2 | 139.4 | 142.9 | 141.8 |
| RightUpperThighGirth | 473.4 | 474.4 | 509.4 | 545.0 | 536.6 |
| RightMidThighGirth | 438.5 | 437.9 | 475.5 | 514.0 | 503.0 |
| RightAboveKneeGirth | 317.8 | 312.9 | 331.3 | 349.2 | 344.1 |
| RightKneeGirth | 282.6 | 283.3 | 300.3 | 317.0 | 312.2 |
| RightBelowKneeGirth | 276.6 | 279.6 | 301.2 | 323.1 | 316.8 |
| RightCalfGirth | 328.1 | 328.2 | 356.4 | 385.3 | 377.1 |
| RightMidCalfGirth | 292.5 | 290.4 | 311.3 | 332.3 | 326.3 |
| RightAnkleGirth | 176.1 | 178.7 | 184.0 | 188.5 | 187.2 |
| RightPalmGirth | 168.2 | 168.9 | 173.9 | 178.1 | 176.9 |
| RightArmholeReference | — | — | — | — | — |
| RightArmpitDepth | 63.0 | 64.1 | 66.0 | 69.5 | 67.1 |
| RightForefootWidth | 87.7 | 88.5 | 90.6 | 93.3 | 92.2 |
| RightHeelWidth | 63.1 | 62.0 | 65.2 | 65.4 | 66.3 |
| RightInstep | 58.2 | 60.4 | 60.2 | 63.7 | 61.2 |
| RightShoulderSlope | 25.8643 | 25.8882 | 24.7253 | 23.6609 | 24.2270 |
| RightShoulderSeam | 191.2 | 196.5 | 209.6 | 223.1 | 218.0 |
| RightSleeve | 530.9 | 529.2 | 545.3 | 559.6 | 555.3 |
| RightBentSleeve | — | — | — | — | — |
| RightOutseam | 926.8 | 940.7 | 968.8 | 998.3 | 987.6 |
| shoulderWidth | 386.4 | 383.7 | 414.1 | 444.8 | 435.3 |
| frontTorso | 156.8 | 161.2 | 166.2 | 195.2 | 168.9 |
| backTorso | 157.8 | 162.2 | 168.1 | 198.1 | 170.0 |
| frontRise | 294.0 | 298.2 | 310.7 | 326.5 | 329.0 |
| backRise | 300.2 | 304.4 | 317.0 | 332.7 | 335.3 |
| crotchPath | 594.2 | 602.6 | 627.7 | 659.2 | 664.3 |
| LeftInseam | 709.5 | 722.2 | 743.7 | 762.2 | 756.8 |
| RightInseam | 709.5 | 722.2 | 743.7 | 762.2 | 756.8 |

## Bind edits and Mesh Sculpt transactions

| Edit | Original mm | Edited mm |
|---|---:|---:|
| shoulderWidth | 386.41 | 356.20 |
| waist | 615.66 | 597.98 |
| LeftUpperArmGirth | 241.32 | 257.41 |
| leftShoulder | 386.41 | 371.30 |
| Editor waistWidth +10 mm → waist | 615.66 | 634.30 |
| Editor shoulderWidth +10 mm → shoulderWidth | 386.41 | 396.30 |

## Single-run timing

Apple M3, Node v24.20.0. Analysis only, excluding adapter and UI. Full audit 224.5 ms. Routine presets in table order took 50.1, 51.7, 51.3, 49.9, 50.4 ms. Process RSS at report time was 389.8 MiB including Vitest and fixtures.
