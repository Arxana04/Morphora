# Phase 2 results

Measured 26 December 2026 on the M2 Mac used in [phase 0](README.md). Everything is on a local branch.

## Character sheets

In the studio: **From pictures → No pictures yet? Character sheets**. The user describes a character, any tool draws
each picture, the studio measures it, and the user approves it. Recipes, checks and storage are in
`apps/creator/src/sheets`.

| Built | Not built |
| --- | --- |
| 13 sheets: master, 3 turnaround, 3 head, 3 face, 3 body (adults only) | The other 17 or so: three-quarter views, nine head turns, vowels, hands, feet, garments, details |
| Checks: one figure, background, heights, outlines, colours, facing | Checks: face landmarks, five fingers, sides of marks, cut-out fringe |
| By hand, by any MCP agent, and with the `agy` command | Paid Gemini key and local models |
| Approval by the user only, two retries, then the user decides | A running job shown in the studio, with a stop button |

An agent cannot approve a picture or state an age. A test holds that.

## S2: Antigravity

`agy` 1.6.4, signed in by the user, without skipping its permission prompts.

- **Where pictures go:** into the conversation's own folder. A shell copy into the job folder is refused in headless mode.
- **`SUCCESS` does not mean a picture exists.** Antigravity draws through a helper agent and can end its turn first. The
  runner checks for a real, new picture file and resumes that conversation once.
- **Count:** 15 drawing runs through the MCP tool gave 8 pictures. Of the 7 without one, 3 followed a wrong instruction
  of ours, since corrected, 1 met the picture limit, and 3 ended without a picture for other reasons.
- **Limits:** the picture limit was used up for 4 hours 35 minutes after 13 pictures. That is more than the 8, because
  Antigravity sometimes draws a picture twice in one run, and one came from a trial by hand. A full 30-picture set does not fit one sitting on this plan.
- **Time:** 52 to 199 seconds for each picture.

![Front, back, left, right and face of one character](s2.jpg)

| Sheet | Result |
| --- | --- |
| Master | Passed on the second try, after the floor shadow was named |
| Back | Passed: outline 93.3% (at least 93%), colours 3.5 (at most 6), heights 0.2% (at most 1.5%) |
| Left | Passed on the second try: colours 5.3, heights 1.3% |
| Right | **Missed:** outline against the left side 81.4%, colours 6.3. Not retried because of the picture limit |
| Face, smile | Passed, but only the background is measured on close-ups |
| Body, front | Not drawn, picture limit reached |

Approvals in this run were clicks in a throwaway test browser, not the user's approval of these pictures.

The first height check looked for where the legs divide, which a side view does not show. It now compares clothing edges.
The 1.5% limit did not change.

**The other direction works too.** Antigravity, connected to the Morphora MCP server for one session, found the studio,
renamed the character, set the height and read the sheet plan in 21 seconds.

## Adult woman in the realistic look

![Mara Ellison from every side, moving, and as a 2D puppet](mara/views.jpg)

The adult V3 bodies are not in the studio yet. They join it through a signed StyleGuard release. Until then [`mara/mara.json`](mara/mara.json) cannot be opened. An original adult character on the V3 body, set by
hand from the pictures above. The automatic photo match was not used for her.

Checked: front, left, back, right, face, both profiles, back of the head, smile, open mouth, walk, run, save, a valid GLB
export (0 errors, with an earlier version of her hair), and a 2D puppet that passes its checks.

Two faults showed up on both V3 bodies and are fixed: the straps of the built-in base layer showed inside the neckline of a
closed top, and hidden skin showed as notches where a collar stands away from the neck.

She was made before the V3 bodies had face sliders, so her face is the unchanged V3 face. New characters can use them.

## Checks

26 December 2026, on the final code of this branch, on a computer in use:

| Check | Result |
| --- | --- |
| Unit tests | 862 of 862 pass with 3 workers. With 9 workers, 6 ran out of time |
| Browser tests | All 71 pass, but **not in one clean run**. In the full run 65 passed, 1 passed on its second try, 2 `ninja` tests failed and held back the 3 assistant tests. All five `ninja` tests and all three assistant tests then passed on their own |
| StyleGuard, AniGuard | 75 and 25 pass |
| Type check, builds, presets, engine, production bundles | Pass |
| StyleGuard browser tests, Rust on Linux | **Not run** |

Two real faults came out of these runs and are fixed:

- Soft-tissue motion vanished below 10 frames a second, because the solver took every slow frame as a pause.
- The V3 face shading had been written into a shader file that StyleGuard's Alex and Anya reviews are tied to. That file
  is back to its reviewed bytes, and the V3 shading is in `packages/material-system/src/modeled.ts`.
