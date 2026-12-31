# Phase 1 dependency audit

Inspected the active shinobi-idles checkout and based the isolated implementation on origin/main 804e316. Local Studio motion and export edits are outside that baseline. Arrows below describe imports. Three is supplied by the host.

| Layer | Existing package or module | Dependencies and decision |
|---|---|---|
| Shared contract | shared-types | Zod, configuration, descriptor, PortableManifest, hashes and security limits |
| Core | character-runtime/portable → importer | shared-types, Khronos validation, GLTFLoader, headless PNG fallback, asset-loader disposal, assembler upperFit and pose correctives |
| Core | asset-loader, asset-registry | shared-types. Template loading and component catalog serve assembly. Portable GLBs need only disposal and embedded resources |
| Core | rigging, material-system | shared-types. Assembly uses bind and material helpers. Portable reconstruction keeps glTF bindings. The engine and Playground add StudioEffects from material-system |
| Extension | character-runtime/index CharacterRuntime and spawnCharacter → character-assembler | registry, loader, materials, rigging, shared-types. Full spawn can resolve a default library. Keep that path out of the game |
| Extension | cloth-engine | rigging, BVH, Zod. Fitting stays upstream |
| Authoring | character-exporter | assembler, materials, shared-types. Snapshot bakes geometry, clips and dependencies into GLB plus optional manifest |
| Authoring | creator, morphora-mcp | runtimeBridge adds preview assets. alexMotion selects library clips. anime links to the shared shader, twinTailMotion handles Studio motion, upperFit delegates to assembler. MCP drives editor sessions |
| Validation | playground, tests, StyleGuard, AniGuard | SDK roundtrip checks meshes, skin, materials, sampled motion and export integrity. AniGuard checks source motion |
| Content | assets, presets, review, submissions | scripts stage runtime files for apps only |

The Studio registry requires component categories, presets and fit records. A finished portable character is a whole scene. Use a small versioned index over CharacterSource with embedded dependencies checked by the importer. Do not resolve wardrobe dependencies over the network.

The SDK owns every resource per load. For concurrent instances, keep a pristine validated template and reconstruct SkeletonUtils clones with independent mixers, morph arrays and correctives. Share immutable geometry, clips and textures until the last lease ends. The game owns scene, renderer, lighting, camera, movement and delta time. Keep optional simulation outside the loading path. No publishing or editor connection is involved.


## Rendering boundary

The shared material-system owns the exact Studio shader in src/anime.ts. The original Creator module is a relative symbolic link so existing Studio imports and protected review paths resolve to the same bytes. Source checkouts need symlink support. The tarball bundles the implementation and needs neither the link nor Creator.

Every engine instance mounts the cel shader and outline group on creation. Ink shares the visible mesh geometry and bone bindings, uses its own materials and tracks morphs, visibility, host viewport and simulated hair. The engine keeps the model subtree exportable. Facial hooks run beneath the composite. Switching wireframe in Playground bypasses illustrative shading for inspection. Disposal removes ink and restores original material hooks before releasing the instance. Plain GLB renderers keep the standard material fallback.
