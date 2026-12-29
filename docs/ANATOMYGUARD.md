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

## Verify a portable GLB in another app

1. Create an original test character from Alex V2 using assets you have permission to export. Record the height, outfit and pose or animation you chose.
2. Export a GLB. Open a fresh scene in the receiving app and import the file. Record the app, version, import settings and any required plug-ins.
3. Compare the height and axis orientation with the studio. Check the mesh, clothing, material slots and textures. Inspect the bone hierarchy and bend a joint to check skinning.
4. Play the exported clips and compare the held pose or keyed movement with the source. Record what happens to the painted eyelids, brows and mouth separately.
5. For each check, record the observed result or mark it **unverified**. Limit compatibility claims to the app and version tested.
