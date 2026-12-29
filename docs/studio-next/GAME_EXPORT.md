# Game export

[Back to the plan](README.md)

Today Morphora exports GLB and JSON. Anime shading, outlines and blinking stay in Morphora's runtime, so an exported
character looks plainer in an engine. This plan closes that gap.

## Quality levels

| Level | Triangles, whole character | Bones | Textures | Use |
| --- | --- | --- | --- | --- |
| Hero | 80,000 to 150,000 | Full | 4K | Close-ups, films |
| LOD 0 | 40,000 to 70,000 | Full | 2K to 4K | Main character |
| LOD 1 | 20,000 to 30,000 | Full, fewer twist bones | 2K | Mid distance |
| LOD 2 | 8,000 to 12,000 | No separate finger tips or toes | 1K | Crowd, mobile |
| LOD 3 | 2,000 to 4,000 | Main bones | 512 | Far away |

These are *targets*. The V2 bodies in the repository have 22,557 and 18,464 triangles before hair and clothes.

- Simplify each part alone and protect outline, face, joints and seams.
- Remove skin hidden under clothes, with an option to keep it.
- Merge materials into at most three draw calls for LOD 1 and lower.
- Keep morph names and bone names the same across levels.
- Compare each level with LOD 0 from the distance where it appears.

## Formats

| Format | Contents |
| --- | --- |
| **GLB** | Mesh, rig, morphs, clips, standard materials. Plain file for compatibility, plus an optional compressed file |
| **VRM 1.0** | Humanoid bones, expressions, look-at, spring bones with colliders, anime material, usage licence |
| **Engine package** | GLB, extra data for shaders and physics, and a small importer |
| **Clips** | Included in GLB, or separate for retargeting |
| **3D print or edit** | OBJ, no rig |

Add the VRM writer with [three-vrm](https://github.com/pixiv/three-vrm) (MIT) as the test reader. The
[VRM 1.0 spring bones](https://github.com/vrm-c/vrm-specification) support sphere and capsule colliders, stiffness, drag
and gravity, which is enough for hair and the *basic* tissue level. Face expressions already use VRM 1.0 names.

FBX is left out of the first version. Unity and Unreal can use GLB through importers. Add FBX through Blender on the
user's machine if testers show they need it.

## Engines

| Engine | Deliverable | Order |
| --- | --- | --- |
| Godot 4 | Example project, importer, anime shader, tissue library | First. Issue [Arxana04/Morphora#72](https://github.com/Arxana04/Morphora/issues/72) already asks for a GLB example |
| Unity | Package with importer, shader and tissue library. Check VRM through [UniVRM](https://github.com/vrm-c/UniVRM) | Second |
| Unreal 5 | Plugin with importer, material and tissue node. [KawaiiPhysics](https://github.com/pafuhana1213/KawaiiPhysics) (MIT) is an alternative for bone motion | Third |
| Web | `@morphora/engine`, already in the repository | Extend with physics and puppets |

All three use `mo-ffi`, a small C interface: create, set pose, step, read bones or lattice, destroy. It allocates nothing
per frame, and one crash test per platform runs in CI.

If an engine has no plugin, the exporter bakes tissue, hair or cloth motion into bones or morph frames.

## Looks outside Morphora

| Look | Export |
| --- | --- |
| Anime | VRM anime material, shade colour texture, outline width in vertex colour, face shadow map, plus source shaders for each engine |
| Realistic | Base colour, normal, roughness, occlusion, subsurface mask |
| Both | A plain fallback that is readable without any plugin |

## Export screen

Choose the engine and quality. The studio shows triangles, draw calls, bones, morphs, texture memory and file size, and
warns before a limit is passed. It also lists what will look different and why, and includes a licence summary of every
asset. Series characters show a warning.

## Checks for each export

1. Khronos glTF validator: no errors.
2. VRM read by three-vrm and by UniVRM.
3. Import again into Morphora: position within 0.1 mm, animation within 0.5 mm.
4. At most 4 bone weights a vertex, each total equal to 1.
5. Scale in metres, feet on the floor, facing the correct way in each engine.
6. Godot runs without a window in CI, loads the character, plays idle and saves a picture.
7. Unity and Unreal projects are checked by a maintainer before each release until licensed build machines exist.
