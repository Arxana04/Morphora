# CP9 · human and hybrid models

These are dressed review candidates exported from the [Anime World Three.js studio](https://github.com/JayDev-27/anime-world/tree/697e7668186da4761b6f9735f073cb05525fc197/tools/cp9). Download a GLB and open it in a glTF viewer or Blender. Each file is self-contained. The adjacent JSON describes its StyleGuard submission.

![Front views of all nine agents](fronts.png)

| Agent | Human | Hybrid |
| --- | --- | --- |
| Rob Lucci | [GLB](Rob_Lucci.glb) | [Leopard](Rob_Lucci_Leopard.glb) |
| Kaku | [GLB](Kaku.glb) | [Giraffe](Kaku_Giraffe.glb) |
| Kalifa | [GLB](Kalifa.glb) | — |
| Blueno | [GLB](Blueno.glb) | — |
| Jabra | [GLB](Jabra.glb) | [Wolf](Jabra_Wolf.glb) |
| Kumadori | [GLB](Kumadori.glb) | — |
| Fukurou | [GLB](Fukurou.glb) | — |
| Spandam | [GLB](Spandam.glb) | — |
| Nero | [GLB](Nero.glb) | — |

[Compare the portraits](portraits.png) · [Check asset and metadata hashes](validation.json)

## Rig and review notes

Revision 0.3.0 uses Morphora's Alex catalog 1.0.0 male_lean bind data and hands with five adapted Alex v2 in-place clips from [0c34256](https://github.com/Arxana04/Morphora/tree/0c3425623fa2d9bbeaacf161c1a21ddc618349a4). Each file contains 62 bones, left and right blink targets, idle, walk, run, sprint and jump. Keep the original bind scale. Apply the scene's reviewScale multiplier to an enclosing group for relative stature and align the lowest sole to the floor. The front sheet frames each model separately.

Check the coat hems in a sprint, Kalifa's stocking seams, Spandam's cape, Kumadori's mane and Fukurou's broad sleeves. Skinning drives the garments. StyleGuard flags potential intersections, stretch and triangle collapse in motion. Generic viewers use standard materials without the studio's outlines or shading ramps. The GLBs contain complete outfits and do not expose interchangeable wardrobe slots.

These files are for review outside the runtime asset registry. Source notices cover the [Anime World code](Anime-World-LICENSE.txt) and [character library](CHARACTER-LIBRARY-LICENSE.txt). No franchise rights, publication approval or training permission are asserted. The reference archive is excluded.
