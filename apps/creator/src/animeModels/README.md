# Anime Models

Open Anime Models on the creator start screen. Each character saves its edit history locally in this browser. Use Pull or Push to sculpt with individual clicks, Tint to recolor a whole joint batch, and the joint controls to adjust proportions and pose. Export writes the visible edited pose as the GLB rest pose with vertex colors and one rigid bone influence per vertex. The preview shader is specific to Three.js.

Derived from [anime-world at 15c0cca](https://github.com/JayDev-27/anime-world/tree/15c0cca602549169fe0061f8c452bb64d53d7d17/src) under the included [MIT notice](source/LICENSE). The source folder contains the geometry builders from leaf/cast and story. models.js adapts shinobi.js and ensemble.js for neutral models without game effects. The upstream code license does not establish rights to franchise characters.

These figures use joint-local geometry including clothing. They do not implement the humanoid_v1 body contract, body morph presets, or wardrobe swapping. Keep them separate from validated base bodies. No gameplay clips are included.

Run `pnpm exec vitest run tests/unit/anime-models.test.ts` from the repository root to verify all eight GLB round trips.

## Studio cast

Studio cast opens the hash-pinned GLBs from review/studio-cast. The Classic selector retains the eight original builders and their separate edit histories. The new previews store per-revision morph weights, material tints, roughness and optional layer visibility on this device. They do not replay the newer Studio JSON recipes or change the published body registry.

Preview playback uses independent copies of the Alex clips. Local bone rotations are relative to the dressed rest pose, with hip translation adjusted for each model. The dressed Alex previews mask covered skin at the waist and thighs. This is a render mask, not collision detection. Extreme poses and morph combinations can still clip, particularly on loose garments. Rights and StyleGuard review remain outstanding.
