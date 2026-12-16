# Black pullover hoodie · male_lean

The hem follows the leading thigh and rotates at the sides. Separate elbow fits let the inner sleeve fold across each rig's pivot. The lowered hood clears the jaw during head turns. The corrections use mesh shape and bone weights. The base body and animation tracks are unchanged.

The [reference motion report](reports/hoodie.glb-ad27eea2b4cb/report.json) found zero exposed skin and shorts intersections across 105 frames, down from 22 and 66 respectively. StyleGuard still flags garment self-contact, including modeled details, and local stretch and compression. The armpits can pinch on high raises. The reference lacks some torso geometry.

Local validation sampled 24 times per clip plus 64 scripted poses for each of four combinations of Alex v1 and v2 with shorts and trousers. All cleared skin and lower clothing at rest and in those motion samples. Extreme body and proportion sliders still show collisions in the separate fit reports. The hoodie remains a preview. The v2 motion sheet shows the waistband lifting on the leading side of a stride.

| Peak stretch sample | Seconds | Region | Triangle | Ratio |
|---|---:|---|---:|---:|
| Idle | 0.682 | left armpit | 1728 | 1.614 |
| Walk_Forward | 0 | left armpit | 1728 | 2.25 |
| Run_Forward | 0 | left armpit | 1728 | 5.537 |
| Sprint_Forward | 0.341 | right armpit | 3089 | 6.066 |
| Jump | 0.545 | left armpit | 1739 | 6.936 |
| Head turn | 0.5 | torso | 5649 | 1.111 |
| Crouch | 0.5 | right sleeve | 539 | 2.274 |
| Arm raise | 0.5 | left armpit | 1771 | 8.533 |
| Torso twist | 0.5 | right sleeve | 937 | 2.227 |
| Combat stance | 1.5 | right armpit | 3134 | 6.265 |
