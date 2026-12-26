# Picture models

A picture model is a solid 3D character built straight from drawings and painted with them. It is a separate route from
fitting a studio character to a photo: it looks closer to the pictures, but it is not made of studio parts.

Code: `apps/creator/src/pictureModel`. In the studio: **Create**, step 2, *Make a 3D model that looks like the pictures*.
Everything runs in the browser. The first use loads 4.8 MB of face models.

## What it needs

One picture of the whole character from the front. Back, left, right and face pictures are optional and can come in any
order. A side that has no picture is estimated: its depth comes from usual proportions and its colors go on from the
front and back.

Arms held straight out (a T-pose) are fine. They are lowered in the front and back pictures first. In the side pictures,
where such an arm is seen end on, the clothes are carried on over the hand.

## How it is built

1. Every picture is cut out and its view recognized. All views are brought to one scale: chin to sole.
2. The outline from the front gives the width, the outline from the side the depth.
3. Hair, face, clothes, arms and legs become separate pieces, painted with their own part of the pictures. What an arm
   or hair hides is filled in from around it.
4. The pieces are bound to the studio skeleton. Blinking, brows and mouth shapes come from the same reading as the
   [2D puppet](PUPPET_2D.md).
5. A braid or ponytail that hangs free of the back in a side picture becomes its own piece, and the clothes go on under
   it. Then thin strands in front of the ears become pieces of their own too.
6. A thin outline is added, and all movements are written into the GLB.

## Movement

`Idle` and `Jump` are the studio's own. The six paces (Stroll, Walk, Trot, Jog, Run, Sprint) are computed for the length
of the model's own legs, so the standing foot does not slide. They replace the recorded walk and run on these models.

Hair hangs on 8 chains of three joints. Hair that ends close to the head stays still. A braid or ponytail has its own
chain of five joints. A skirt, dress or long coat hangs
on 10 chains of two joints and is lifted by the legs under it. Trousers are left alone. The swing is simulated once and
baked into every movement, so it also plays in other programs.

This is movement of hair and cloth only. Picture models have no soft-tissue motion and no chest, hip or glute settings.

The paces and springs adapt [Anime Pilot](https://github.com/andrewtdiz/anime-pilot), MIT. See
[the notices](../../apps/creator/THIRD_PARTY_NOTICES.md).

## Known limits

- Hands are flat shapes with the drawn fingers, not modeled hands.
- Where two pictures meet, at about 40° from the front, a seam can show in hair and at the hem.
- Fingers hidden by a T-pose fist or seen end on are not invented.
- The undersides of shoes are guessed and look rough.
- Colors that differ between the pictures are not evened out.
- Shading is painted in. A light in another program does not change it.
