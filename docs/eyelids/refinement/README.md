# Alex V2 · Relaxed refinement

| Previous Relaxed at 7c650b2 | Refined |
|---|---|
| ![Previous](before/front.jpg) | ![Refined](after/front.jpg) |
| [Nine views before](before/views.jpg) | [Nine views after](after/views.jpg) |

The first row shows front and both three-quarter angles. The second shows profile, eyes and mouth. The third shows half closure, full closure and recovery. Both captures use the same Studio illustration pass and camera settings.

The previous preset held the lower lid high, biased gaze upward and widened the mouth. The new pose leaves gaze free for Presence and reduces lid compression. Alex's composed portrait now bakes amber shading and two reflections per eye into the existing sRGB map. The pupils retain their authored ellipse. Iris tint and resizing still run on the editable map. The lip adjustment fades during speech.

[Neutral blend](after/transition.jpg) · [Blink](after/blink.jpg) · [Five angles](after/expressions.jpg) · [Alex edits](after/male-edited.jpg) · [Anya edits](after/female-edited.jpg) · [Pink Doll](after/female_pink_doll_v1.jpg) · [Ruby Doll](after/female_ruby_doll_v1.jpg)

After building packages, run `node styleguard/presence/lids.mjs docs/eyelids/refinement/after --detail` for the front and nine views. Omit the flag for the full set of strips.

The GitHub browser job samples Alex's pupil regions and compares draw calls, triangles and texture counts before and after the blink. This checks resource stability during recovery. Desktop frame rate, physical corneal contact and unmerged eye styles remain unverified.
