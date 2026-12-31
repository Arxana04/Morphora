# Relaxed in Studio

| Alex before | Alex after |
|---|---|
| ![Previous](before.png) | ![Updated](after.png) |

Open [the local comparison](index.html) for the transition, blink scrubber and lash overlays. The replay uses nine sampled poses. Studio renders use the same camera, lights and illustration pass. The baseline uses f2207b9.

[Before](expressions-before.jpg) and [after](expressions.jpg) show front, both three-quarter views and both profiles. Rows show neutral, relaxed, soft smile, happy, curious, angry, sad, surprised, relaxed speech, closed eyes and each wink.

Each strip shows Relaxed, gaze, speech, half closure and full closure.

- [Alex](male.jpg) and [edited Alex](male-edited.jpg)
- [Anya](female.jpg) and [edited Anya](female-edited.jpg)
- [Ruby Doll](female_ruby_doll_v1.jpg) and [Pink Doll](female_pink_doll_v1.jpg)

After building packages, regenerate sheets with `node styleguard/presence/lids.mjs docs/eyelids`. Append `--contours` for the shader overlays. Review the cyan lash against the green seam at full closure and inspect the normal render for iris bleed.

These portraits use UV contours on the existing head mesh. The overlays show painted contact only. They cannot certify physical eyeball clearance, topology or every customized face. Modeled eyes use their existing blink morphs. New eyes on separate branches need integration review.
