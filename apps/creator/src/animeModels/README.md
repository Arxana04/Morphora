# Anime Models

Open Anime Models on the creator start screen. Each character saves its edit history locally in this browser. Use Pull or Push to sculpt with individual clicks, Tint to recolor a whole joint batch, and the joint controls to adjust proportions and pose. Export writes the visible edited pose as the GLB rest pose with vertex colors and one rigid bone influence per vertex. The preview shader is specific to Three.js.

Derived from [anime-world at 15c0cca](https://github.com/JayDev-27/anime-world/tree/15c0cca602549169fe0061f8c452bb64d53d7d17/src) under the included [MIT notice](source/LICENSE). The source folder contains the geometry builders from leaf/cast and story. models.js adapts shinobi.js and ensemble.js for neutral models without game effects. The upstream code license does not establish rights to franchise characters.

These figures use joint-local geometry including clothing. They do not implement the humanoid_v1 body contract, body morph presets, or wardrobe swapping. Keep them separate from validated base bodies. No gameplay clips are included.

Run `pnpm exec vitest run tests/unit/anime-models.test.ts` from the repository root to verify all eight GLB round trips.

## Versioned collections

Naruto V1 and Attack on Titan V1 use the original builders. Naruto V2 uses the existing pinned shinobi rigs. One Piece V2 opens Luffy revision 2.0.1 with a shorter skin mask below the shorts, revised leg weights and cel-shaded hair. The previous file and its local edits remain separate.

Every collection has an explicit roster under `review/anime/<series-slug>/v<generation>/`. Follow the [submission rules](../../../../AGENTS.md#anime-model-routing) before adding models. The editor rejects missing or mismatched rig pins.

The new previews store per-revision morph weights, material tints, roughness and optional layer visibility on this device. They do not replay the newer Studio JSON recipes or change the published body registry.

Preview playback uses independent copies of the Alex clips. Local bone rotations are relative to the dressed rest pose, with hip translation adjusted for each model. The dressed Alex previews mask covered skin at the waist and thighs. This is a render mask, not collision detection. Extreme poses and morph combinations can still clip, particularly on loose garments. Rights and StyleGuard review remain outstanding.

## One Piece V1

In Anime models choose **One Piece V1**. CP9 opens with Rob Lucci. Select Lucci, Kaku or Jabra to switch between human, hybrid and full animal rigs. Choose NPCs for five Water Seven and ten Enies Lobby roles. Rest enables the Classic surface tools, pose controls and GLB export. Edits stay local to each form. The dressed models have fixed outfits. Each uses its own motion clips. NPCs also have Talk and Work.

The CP9 previews come from the [human and hybrid submission](../../../../submissions/cp9/README.md) and the [animal review archive](../../../../review/cp9-animals/README.md). The build verifies the selected GLBs against the preview inventory and serves each file separately. Keep the quadrupeds outside the humanoid registry. The NPC geometry and poses adapt [Anime World 697e766](https://github.com/JayDev-27/anime-world/tree/697e7668186da4761b6f9735f073cb05525fc197/src/sea) under the [source notice](source/LICENSE).

Run `pnpm exec vitest run tests/unit/one-piece.test.ts` after building the packages to check the selected models, clips and rigs. The review channel carries no approval for publication in the signed library.
