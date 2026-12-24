# AnatomyGuard

AnatomyGuard is Morphora's rig: what each part of a character can do, how far it may go, and proof that it works.
Open it in the studio under **Pose & rig**, or let an assistant use `morphora_pose`.

It covers the Alex V2 and Anya V2 bodies.

## What is rigged

| Part | Controls |
| :-- | :-- |
| Torso | Hips, waist, chest and upper chest: bend, lean, turn |
| Head | Neck and head: look down, lean, turn |
| Arms | Shoulder, upper arm, elbow, wrist, with forearm twist |
| Hands | Every finger in three joints, plus spread |
| Legs | Upper leg, knee, ankle, toes |
| Eyes | Look direction, each lid on its own, widen, squint |
| Brows | Each side up and down, worry, frown |
| Nose and cheeks | Wrinkle, flare, puff |
| Mouth and jaw | Jaw open and sideways, lips, each corner, width, tongue |

Angles are degrees from standing straight with the arms hanging. Left and right share signs, so equal numbers on both sides
make a symmetrical pose. Ranges follow published joint measurements for adults, rounded for animation. The list lives in
[`pose.ts`](../packages/shared-types/src/pose.ts); a saved pose with an impossible angle is refused.

## Posing

- **Rotate** (`R`): click a joint and turn its rings. The rings stop at the human limit.
- **Drag** (`G`): pull a hand or foot and the arm or leg follows.
- Nine body poses, eight hand shapes and fourteen expressions to start from. **Keep** stores your own.
- **Both sides** mirrors while you work. **Flip** swaps left and right.
- **Animate** adds a timeline. Set the time, change the pose, and a key appears. `K` adds one by hand.

One change is one undo step. The pose and the animation are saved with the character.

## Movement check

**Test every movement** drives each joint, finger and face control to both ends of its range and measures the result on the
real mesh. A joint passes when it reaches the wanted angle and the skin around it follows. A face control passes when the
picture of the face changes. The end-to-end tests run it on both bodies, 72 parts each.

It does not judge beauty: a pass means the part moves correctly, not that every extreme pose looks good in every garment.

## In a game

- The GLB carries the pose as `Held_Pose`, or your keys as `Custom_Animation`, next to the ready-made clips.
- Bone movement plays in any engine. Lids, brows and mouth shapes are painted by Morphora's own materials, so they show in
  the studio and in the Morphora runtime, but not in a plain GLB.

  ## Portable GLB Export & Receiving-App Verification

A plain `.glb` export is a portable interchange snapshot, not a full Morphora runtime state.

### Scope & Asset Rules
- Use only a fresh original character or authorized asset (Alex V2 foundation only; no ripped or noncommercial assets)[cite: 11].
- Documentation-only change; do not modify runtime or engine code[cite: 11].

### What Transfers vs. What Doesn't
- **Expected to transfer (verify in receiver):** mesh geometry, scale, skeleton/hierarchy, animation clips, and basic PBR/material slots[cite: 11].
- **Not preserved in plain GLB:** Morphora's painted facial performance (verify and describe exact behavior rather than assuming full fidelity)[cite: 11].

### Walkthrough
1. Create a fresh original character using the Alex V2 foundation[cite: 11].
2. Export the character to `.glb`.
3. Open the `.glb` in the receiving app/fixture (note exact app name and version tested, plus any prerequisites)[cite: 11].
4. Inspect **scale**, **skeleton**, **clips**, and **materials**, and record anything **not verified** (do not claim unsupported engine compatibility)[cite: 11].
