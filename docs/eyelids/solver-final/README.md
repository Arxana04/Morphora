# Shared eye contours

| Alex before (8aa1fab) | Alex after |
|---|---|
| ![Before](../refinement/after/front.jpg) | ![After](front.jpg) |
| [Angles and details](../refinement/after/views.jpg) | [Angles and details](views.jpg) |

The neutral portrait, face customization, expression margins and blink now share sampled curves in local portrait coordinates. The left and right closures interpolate independently toward the same anatomical seam for that style. The shader moves the iris sample with gaze and clips the pigment and reflections at the live margins. The previous face warp altered the iris and the aperture together.

| Alex | Anya |
|---|---|
| ![Alex blink](male.webp) | ![Anya blink](female.webp) |
| [Contour overlay](male-contours.jpg) | [Contour overlay](female-contours.jpg) |
| [Edited face](male-edited.jpg) | [Edited face](female-edited.jpg) |

The overlays show the neutral upper margin in violet, current lash in cyan, lower margin in orange and contact seam in green. Each row advances closure by 25%. The recordings sample the runtime blink curve every 20 ms.

## Expression sheets

[Alex composed](male-views.jpg) · [Alex original](original-views.jpg) · [Anya](female-views.jpg) · [Ruby Doll](female_ruby_doll_v1-views.jpg) · [Pink Doll](female_pink_doll_v1-views.jpg)

Columns show front, three-quarter and profile. Rows show neutral, relaxed, happy, angry, sad, surprised, sleepy (62% closure), confident (smirk), speech, half blink, full closure and each wink.

Run the following from the repository root after building packages.

```sh
node styleguard/presence/lids.mjs docs/eyelids/solver-final
node styleguard/presence/lids.mjs docs/eyelids/solver-final --original
node styleguard/presence/lids.mjs docs/eyelids/solver-final --detail
node styleguard/presence/lids.mjs docs/eyelids/solver-final --contours
```

The evidence covers painted UV0 eyes. Native faces retain their authored blink morphs and skinning. This change does not reconstruct missing physical eyeballs, prove mesh clearance or add independent left and right shape editors. Unmerged eye styles and native performance remain unverified. GitHub runs the automated checks.
