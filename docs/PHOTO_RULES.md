# Match rules for characters from pictures

**From pictures** and `morphora_character_from_image` compare the finished character with its pictures and
check it against fixed limits. Everything runs on your computer without an AI model writing settings.
The limits live in `apps/creator/src/photo/rules.ts`.

| Rule | Limit |
| --- | --- |
| Outline from the front and the back | at least 88% overlap in the pose of the picture |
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
behind. Side views add colors and clothing. Their outlines are not compared yet.

**Not read from pictures.** Weapons and other carried objects, tattoos, and scars or muscle lines on the body. Add props
with **Props and video** or `morphora_import_model`.

## Changing the rules

- Do not loosen a limit to make a result pass. Improve the reader, the fit or the character engine.
- Every reading needs clear evidence. When unsure, leave a detail out instead of guessing.
- Add a drawn, original example to `tests/unit/photo-rules.test.ts` for every new reading, with one that must not trigger it.
