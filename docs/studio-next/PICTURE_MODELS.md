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
   or hair hides is filled in from around it. A soft shadow on the floor is taken off with the ground.
4. The pieces are bound to the studio skeleton. Blinking, brows and mouth shapes come from the same reading as the
   [2D puppet](PUPPET_2D.md).
5. A braid or ponytail that hangs free of the back in a side picture becomes its own piece, and the clothes go on under
   it. Then thin strands in front of the ears become pieces of their own too. Two tails at the sides of the head each
   become a piece as well. That needs a back picture and a side picture, open ground between each tail and the neck, and
   a nape without hair.
6. A bare hand that is held clear of the body becomes a modeled hand with five fingers. The picture gives its length,
   direction, skin and nail color. A glove can also become a modeled hand when it has a distinct outline and color
   separate from the sleeve; it has no nails. Clear spread, closed and pointing silhouettes give the finger pose.
   Unclear bare hands keep the relaxed pose. Small contrasting ring and tattoo marks on bare hands are painted on the
   visible front, not modeled as separate jewelry. Hands that blend into clothes or have an unclear silhouette may stay
   as drawn.
7. A white collar that stands up beside the neck becomes its own piece. An ear that the side picture shows between
   strands lies under the hair, so it does not show from the front.
8. A thin outline is added, and all movements are written into the GLB.

## Movement

`Idle` and `Jump` are the studio's own. The six paces (Stroll, Walk, Trot, Jog, Run, Sprint) are computed for the length
of the model's own legs, so the standing foot does not slide. They replace the recorded walk and run on these models.

Long hair is followed into dyed ends when its colour fades from one into the other. Cloth that begins at an edge is never
taken for hair. Locks in front of the shoulders go on from the hair above them, as far forward as the side picture shows.
At the top they swing with that hair, further down they move with the chest.

Hair hangs on 8 chains of three joints. Hair that ends close to the head stays still. A braid, a ponytail and each of
two side tails has its own chain of five joints. A skirt, dress or long coat hangs
on 10 chains of two joints and is lifted by the legs under it. Trousers are left alone. The swing is simulated once and
baked into every movement, so it also plays in other programs.

This is movement of hair and cloth only. Picture models have no soft-tissue motion and no chest, hip or glute settings.

The paces and springs adapt [Anime Pilot](https://github.com/andrewtdiz/anime-pilot), MIT. See
[the notices](../../apps/creator/THIRD_PARTY_NOTICES.md).

## Known limits

- The finger pose and glove must be clear in the silhouette and color. Ambiguous hands stay relaxed or flat.
  Only marks visible in the front drawing are carried over; thin lines along fingers are ignored as line art,
  and hidden tattoos or jewelry geometry are not invented.
- Where two pictures meet, at about 40° from the front, a seam can show at the hem.
- In fast movements the dark inside of long hair can show for a moment beside a lock on the chest.
- Thin lines of shine in the hair that have nearly the color of the skin can be taken for skin in the side and back
  pictures. This mostly concerns very pale shine on ginger or brown hair.
- Fingers hidden by a T-pose fist or seen end on are not invented.
- The undersides of shoes are guessed and look rough.
- Side tails that lie against the neck, and a single side tail, stay part of the hair of the head and look rough from the
  side. A side tail over the shoulder is laid in front of it, so its end does not show from the back.
- Colors that differ between the pictures are not evened out.
- Shading is painted in. A light in another program does not change it.
