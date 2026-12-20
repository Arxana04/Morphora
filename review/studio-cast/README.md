# Studio model review

These GLBs were exported from the local Studio workspace. Each contains the dressed model in its rest pose with 62 bones and no animation clips.

![Front and back views of Sakura, Naruto, Itachi and Kakashi](lineup.webp)

| Model | Studio revision | Body | Skinned meshes |
|---|---|---|---:|
| [Sakura](Sakura.glb) | Native cast 0.1.0 | cast_female_sakura_body | 12 |
| [Naruto](Naruto.glb) | naruto@4 | Alex v2 | 11 |
| [Itachi](Itachi.glb) | itachi@2 | Alex v2 | 11 |
| [Kakashi](Kakashi.glb) | kakashi@3 | Alex v2 | 16 |
| [Hinata](Hinata.glb) | hinata@2 | Anya v2 | 11 |
| [Neji](Neji.glb) | neji@2 | Alex v2 | 9 |
| [Monkey D. Luffy](Luffy.glb) | luffy@2 | Alex v2 | 7 |

Luffy uses the [original project](Luffy.project.json) with Alex V2 geometry rebound to the Alex 1.0.0 technical reference skeleton. The adjacent Luffy.json contains the review metadata. The preview exceeds the suggested triangle budget and has topology and PBR hair warnings.

Open each GLB in a glTF viewer or Blender. The adjacent JSON records the local Studio configuration, including the body preset and garment IDs. Rebuilding from those settings requires the local Studio recipes and assets. The editor on main uses an earlier model format and cannot replay these settings.

Run the following from the repository root to compare geometry and rig validation with the recorded hashes. The Node loader may warn about embedded textures because it lacks browser image decoding. Inspect those separately in a browser.

```sh
pnpm build:packages
node review/studio-cast/verify.mjs | diff - review/studio-cast/validation.json
```

These are review candidates outside the publication registry. No StyleGuard approval or redistribution rights are implied. See the [source attribution](../../apps/creator/src/animeModels/README.md).
