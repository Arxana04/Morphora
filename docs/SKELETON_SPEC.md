# Standardized Humanoid Skeleton Specification (`humanoid_v1`)

## 1. Coordinate System & Units

- **Units**: `1.0` world unit = `1.0` meter.
- **Up Axis**: `+Y`
- **Forward Axis**: `+Z` (character faces `+Z`)
- **Right/Left**: Character's right is `-X`, character's left is `+X` (standard glTF right-handed coordinate system).
- **Root Origin**: `(0, 0, 0)` placed at floor level centered between both feet.
- **Rest / Bind Pose**: Neutral A-pose (arms angled ~35° downward from horizontal, palms facing inward/slightly back, legs straight, feet flat at `Y = 0`).

## 2. Required Bone Hierarchy (`humanoid_v1`)

```text
Root
└── Hips
    ├── Spine
    │   └── Chest
    │       └── UpperChest
    │           ├── Neck
    │           │   └── Head
    │           │       ├── LeftEye
    │           │       ├── RightEye
    │           │       └── Jaw
    │           ├── LeftShoulder
    │           │   └── LeftUpperArm
    │           │       └── LeftLowerArm
    │           │           └── LeftHand
    │           └── RightShoulder
    │               └── RightUpperArm
    │                   └── RightLowerArm
    │                       └── RightHand
    ├── LeftUpperLeg
    │   └── LeftLowerLeg
    │       └── LeftFoot
    │           └── LeftToes
    └── RightUpperLeg
        └── RightLowerLeg
            └── RightFoot
                └── RightToes
```

All 24 bones listed above are **required** for `humanoid_v1` compliance unless explicitly mapped via `boneMapping` in asset metadata.

## 3. Optional Extension Bones

Future phases may include optional child bones under the required hierarchy:

- **Fingers**: `LeftThumbProximal`..`LeftLittleDistal`, `RightThumbProximal`..`RightLittleDistal` under `LeftHand` / `RightHand`.
- **Twist joints**: `LeftUpperArmTwist`, `LeftLowerArmTwist`, `RightUpperArmTwist`, `RightLowerArmTwist`, thigh/shin twists.
- **Hair & Clothing physics**: `Hair_*`, `Skirt_*`, `Cape_*` chains.
- **Facial controls**: `Brow_*`, `Lid_*`, `Lip_*` (or blendshapes).

## 4. Attachment Sockets (Rigid Attachments)

| Socket Name | Parent Bone | Typical Usage |
|---|---|---|
| `socket_head_top` | `Head` | Hats, crowns, hairpins |
| `socket_face_eyes` | `Head` | Glasses, visors, masks |
| `socket_left_ear` / `socket_right_ear` | `Head` | Earrings |
| `socket_back` | `UpperChest` | Backpacks, capes, holstered weapons |
| `socket_hand_l` / `socket_hand_r` | `LeftHand` / `RightHand` | Weapons, shields, props |
| `socket_hips_l` / `socket_hips_r` | `Hips` | Sidearms, pouches |

## 5. Bone Mapping & Validation Policy

- Imported assets with Mixamo (`mixamorig:*`), VRM (`J_Bip_*`), or Blender (`hips`, `spine`, `upper_arm.L`, etc.) naming conventions are normalized through the `@character-studio/rigging` bone-alias resolver.
- **Matching names alone do not guarantee animation compatibility**: the validator also verifies parent-child hierarchy order, positive finite bone lengths, non-zero bind-matrix determinants, and normalized skin weight sums on skinned meshes.
