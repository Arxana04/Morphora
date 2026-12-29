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

## Verify a portable GLB in Three.js

Tested with Three.js 0.188.0 in Chromium on macOS, using its standard GLTFLoader and AnimationMixer. No plug-in or Morphora runtime was loaded in the receiving scene.

1. From a clean checkout with Node 24 and pnpm 12.29.0, run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm --filter @character-studio/creator preview --port 4173`. Open [the studio](http://localhost:4173/#/studio).
2. Create a male character on Alex V2, name it Robin and keep the default hair, T-shirt and shorts. In Pose choose Guard and export a plain GLB. Turn on animation, put the playhead halfway along the 1.5-second track, select Punch and export a second GLB.
3. On a fresh Three.js page load each GLB over HTTP with GLTFLoader. Leave scale at 1. Measure the loaded character before starting any animation. The export panel’s game example automatically starts Idle with a fade, so omit its playback helper and render loop for this check.
4. Use this measurement in place of the game example, once per file. Use `Held_Pose` for the first and `Custom_Animation` for the second. Inspect the scene’s bones, skinned meshes, materials and color maps with `character.traverse`.

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const { scene: character, animations } = await new GLTFLoader().loadAsync('/robin.glb');
character.updateMatrixWorld(true);
console.log(new THREE.Box3().setFromObject(character, true).getSize(new THREE.Vector3()));
const mixer = new THREE.AnimationMixer(character);
const clip = animations.find(c => c.name === 'Held_Pose' || c.name === 'Custom_Animation');
mixer.clipAction(clip).reset().setEffectiveWeight(1).play();
mixer.update(0);
const hand = character.getObjectByName('LeftHand');
const position = () => hand.getWorldPosition(new THREE.Vector3());
const start = position();
mixer.update(clip.name === 'Held_Pose' ? 0.2 : 0.75);
console.log(clip.name, position().distanceTo(start));
```

| Check | Observed result |
| --- | --- |
| Scale | Both files measured 1.700 m on Y before playback. Guard lowered the height to 1.630 m. |
| Skin and skeleton | Both files loaded 62 bones and three skinned meshes. After playing Guard, rotating LeftLowerArm by 0.4 radians about local X moved LeftHand by 0.098 m. |
| Clips | The one-second `Held_Pose` kept the hand still at 0.2 s. The 1.5-second `Custom_Animation` moved it 0.404 m by 0.75 s. Both also listed Idle, Walk_Forward, Run_Forward, Sprint_Forward and Jump. |
| Materials | Each loaded one distinct color map and four materials for hair, skin, T-shirt and shorts. |

Plain GLB omits painted facial performance, dynamic screen-space ink width and two-tone cel bands. Setting `studioEffect: true` can bake static `*_StudioInk` outlines. The optional outlines, exact rendered color match, deformation at every joint and compatibility with other applications remain **unverified**.
