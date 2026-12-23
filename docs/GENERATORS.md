# Hair design and local generators

## Design your own hair

Open **Hair** and choose a cut under **Design your own**. Hair grows on the head
that is loaded, so it fits Alex and Anya and rests on whatever they wear. Sliders
cover length, volume, spikes, parting, curls and color. **Undercut** clips the
sides and back smooth in a second color, from the lower edge of the main hair down
to the nape. **Painted shading** keeps the crown light, darkens the lower edge and
keeps pale hair from rendering flat white. On the **Tousled** cut the tip color is
also the color of that lower edge. The design is saved with
the character (`appearance.hairDesign`), animates with the hair springs and is
part of the GLB export. **Back to styles** restores the previous hairstyle.

An AI assistant can go further with `morphora_design_hair`: up to 96 hand-placed
locks, each a path of 2 to 16 points.

## Text to motion

Type a sentence in **Animation → Text to motion**. NVIDIA Kimodo creates the
motion on your own computer and Morphora fits it to the character.

```bash
pnpm motion:setup   # once; needs uv and about 6 GB of disk
pnpm dev
```

- Runs on NVIDIA GPUs, Apple silicon or the CPU. A 5-second clip took 44 seconds
  on a MacBook Air M2 with 16 GB of memory.
- **Stay in place** removes travel. **Smooth loop** blends the end into the start.
- Hands hold a relaxed pose. Kimodo files list finger joints but never move them,
  and the SOMA model has no face motion.
- Changing height or proportions while a clip plays fits the motion again.
- **Open motion clip (.npz)** plays files made by Kimodo or by
  [kimodo-qwen-adapter](https://github.com/ubaada/kimodo-qwen-adapter). This also
  works on the published website.

| Component | License |
| :-- | :-- |
| [Kimodo](https://github.com/nv-tlabs/kimodo) code | Apache-2.0 |
| Kimodo-SOMA-RP-v1.2 weights | NVIDIA Open Model License |
| [Qwen adapter](https://huggingface.co/ubaada/kimodo-qwen3-0.6b-adapter) and Qwen3-Embedding-0.6B | Apache-2.0 |

Versions are pinned in `packages/generators/lib/engines.mjs`. Weights and Python
packages live in `.morphora/motion`, which git ignores. Delete that folder to
uninstall.

## Video to animated model

[ActionMeshV2](https://github.com/facebookresearch/actionmeshv2) turns a video
into a moving 3D model. **Its FAIR Noncommercial Research License covers the
tool, the weights and everything made with them. Do not put results in a
commercial game.** Morphora contains none of its code or weights.

1. On a computer with an NVIDIA GPU, install ActionMeshV2 from its README.
2. Start Morphora with the location of that install:

   ```bash
   MORPHORA_ACTIONMESH_HOME=/path/to/actionmeshv2 \
   MORPHORA_ACTIONMESH_PYTHON=/path/to/its/venv/bin/python pnpm dev
   ```

3. Open **From pictures → Props and video → Video → animated model**.

Any self-contained animated `.glb` can be imported in the same panel, plays in
the viewport and is exported with the character when attached to the body.

**Unverified:** the connection to ActionMeshV2 is tested with a stand-in process.
It has not been run against the real model, because no NVIDIA GPU was available.

## Security

Generators run only inside the local dev or preview server, never on the
published site. They accept requests from the studio's own page on the same
computer, run one job at a time without a shell, and delete a job's files when it
ends. `.npz` files are read as plain numbers; pickled data is never loaded.
