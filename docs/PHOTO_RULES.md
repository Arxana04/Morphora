# Match rules for characters from pictures

**From pictures** and `morphora_character_from_image` compare the finished character with its pictures and
check it against fixed limits. Everything runs on your computer without an AI model writing settings.
The limits live in `apps/creator/src/photo/rules.ts`.

| Rule | Limit |
| --- | --- |
| Outline from the front, the back and the side | at least 88% overlap in the pose of the picture |
| Outline of the face with hair | at least 92% overlap |
| Outline of the back of the head | at least 90% overlap |
| Hair outline | at least 85% overlap |
| Eyes, brows and mouth of a drawing | at least 60% of ink, white and color in the same places |
| Jaw and chin | at most 3% of the face width off |
| Proportions | at most 8% of the head height off, 3% for the face |
| Color of each part | difference of at most 6 (CIE76), judged where the part shows best |
| Details that were read | each one is on the finished character: shut eye, scar over the eye, earrings, sash, armband, open front, buttons |

The limits are goals. A character can look right and still miss some, and the report says which ones and by how much.

**Rounds.** Tick *Repeat until every rule passes*, or pass `rounds: 3`. Each round starts from the last result. Every
stage then runs until it stops improving, so a round takes one to two minutes. A round that gets no closer is thrown away and
fitting stops. Calls from an agent start no round that would not fit in the time of one call.

**Pictures that help most.** One of the whole figure from the front, one close-up of the face from the front, and one from
behind. Add one straight from the side for the depth of the torso and neck, which no other view shows. It must show the
whole figure down to the feet and some hair, which tells which way it faces. A three-quarter view is recognized and not
used for depth. The contour of the chest is never set from a picture.

**Large heads and eyes.** The face detector knows people. Where it is unsure, eyes, nose, mouth and chin are measured on
the drawing, and the finished character is measured the same way. A head clearly larger than usual sets **headSize**, up
to twice the normal size.

**Photo-like pictures.** The adult V3 bodies are not in the studio yet. They join it through a signed StyleGuard release. The adult V3 bodies have a modeled face, so eyes, brows, nose, mouth and jaw are matched point by
point with its sliders. The painted portraits of Alex and Anya can only follow a drawn face that way. Long hair without a
fringe is read as **Parted**, with the parting on the side where it lies.

**Shoes.** The dark shadow under trousers is not taken for the color of the shoe. White shoes on a white ground are kept
where the person model is sure of them.

**Not read from pictures.** Hair ornaments, ribbons, a second collar under a dress, patterns, weapons and other carried
objects, tattoos, and scars or muscle lines on the body. Add props with **Props and video** or `morphora_import_model`.

**Ponytails.** A tail that hangs clear of the neck in a side picture settles the haircut and the height of its tie. Loose
hair lies against the back and never counts as one.

**Socks.** On bare legs, cloth from the shoe up to where the skin begins is a sock, with its color and height.

**Size of the head.** In a small picture of the whole figure the chin is often taken for a point on the neck. The face
picture corrects that when the eyes and the width of the hair agree. A side view that was read as another front view is
recognized by its narrow shoulders.

**Brows and eyes.** Arched brows end low at the nose on every face, so only a clearly steeper line is a frown. A brown iris
has the hue of skin and still counts as an iris.

**Chin.** Without a line of its own the chin ends at its shadow on the neck. When only a collar ends the scan, the jaw is not
read at all, and its rule is left out of the count.

**Tilt.** On drawn faces a turn to the side is followed, but a slight tilt up or down is not: the detector reads up to 14
degrees from a face that looks straight ahead.

**Clothes.** Sleeves and hems are measured, and a few more cuts are tailored to see how loose the clothes are, from the
front, the back and the side.
Robes keep their cut. One cloth down to a wide hem over two thin legs is read as a dress: a top and a skirt of the same
color, with a band along the hem and tights where the picture shows them.

## Measuring the fit

`pnpm bench:body` draws 24 characters of known shape, rebuilds them from the outlines alone and prints the error in
millimetres. Run it before and after changing anything in `apps/creator/src/photo/align`. See the
[results](studio-next/results/README.md#p01-and-p03-known-shapes).

## Changing the rules

- Do not loosen a limit to make a result pass. Improve the reader, the fit or the character engine.
- Every reading needs clear evidence. When unsure, leave a detail out instead of guessing.
- Add a drawn, original example to `tests/unit/photo-rules.test.ts` for every new reading, with one that must not trigger it.
