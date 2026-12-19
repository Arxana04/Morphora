# Character inheritance review

Use the [Alex standard](../standards/ALEX_CANONICAL_INHERITANCE.md) with the [authoring guide](../instructions.md). A request such as “Create a character from these references. StyleGuard.” invokes the full character pipeline. A garment-only request uses the same foundation and fitting rules without rebuilding the wearer.

## Choose the foundation

The [versioned inventory](../standards/canonical-inheritance.standard.json) records exact GLBs and a Git commit for the shared implementation. Use that commit to recover the historical code, and record the actual candidate commit and any local changes separately. The GLB digest covers the geometry, topology, UVs, materials, joint placement, inverse binds and weights. It cannot identify the runtime code or prove approval.

| Reference | Use | Limitation |
|---|---|---|
| Alex and Anya 1.0.0 | Independent [technical catalog](../reference-assets/base-bodies/catalog.json), preset and rig comparison | [Missing anatomy](ANATOMY.md) leaves parts of fit unverified. A proxy or mask does not prove skin clearance. |
| Alex and Anya 2.0.0 | Creator development comparisons for anatomy, face, hair, [rendering](../instructions/anime-v2.md) and editing | Both are preview assets. Require independent review before publication. Never swap one into a legacy save. |

Check the registry and Creator runtime bridge together. Alex v2 resolves through the development preview path. Verify the latest approved revision for the intended scope. If that evidence is missing, record the gap. Keep development work experimental. For a foundation upgrade, add a new version, retain the prior files and identifiers, test opening old saves, explicit migration and rollback, then regenerate candidate evidence.

From the StyleGuard directory, run `npm test -- tests/canonical-inheritance.test.ts` to verify inventory integrity. Standalone releases omit Creator previews and skip those two comparisons. This check cannot certify a derived character.

## Record for each candidate

Copy this section into the character's review notes. Keep the strict [asset sidecar](ASSET_SPECIFICATION.md) unchanged. For every row give the result, an evidence path and an observation. Explain any inapplicable item. Mark missing, skipped or explicitly deferred tests **unverified** and list the remaining work.

- Character ID and revision, candidate commit, exported file and SHA-256
- Standard version, foundation ID, version, digest, preset, rig and approval evidence
- Reference views and rights, uncertain features, intended deviations and rationale
- Requested validation mode, actual commands, profile versions and report paths
- Character recipe, component revisions, morphs, proportions, regional edits and sculpt data

| Stage | Evidence to capture |
|---|---|
| 1–2 · Foundation and target | Compare reference proportions with the selected body. Record age cues, height, build, shoulders, waist, hips, limb lengths and head ratio. Identify what needs to change. |
| 3 · Anatomy | List preset and morph choices before regional edits. Show skin, clay and wireframe from the same evaluated anatomy. Confirm continuous neck and joints, unchanged UV correspondence and original primitive order where inherited. Justify new geometry. |
| 4–5 · Head and identity | Compare face cuts at zero and full strength, then restore. Show the target without hair, including profile, lids, brows, markings and chin. Check [both blinks](../instructions/blink.md) and expressions. |
| 6 · Hair | Show the complete scalp and six [hair views](../instructions/hair.md). Compare root volume, grouped locks and highlights with Alex. Demonstrate removal, replacement, recolouring, editing and secondary motion. |
| 7–9 · Outfit, accessories and fitting | Remove and replace each layer independently. Compare bare anatomy before and after. Refit through the Universal Clothing Engine after morph, proportion, sculpt and joint changes. Inspect [clearance](FITTING.md), folds, seams, attachment drift and hidden areas on the export. |
| 10 · Animation | Check joint placement and corrected weights. Record [motion](MOTION.md) extrema for walk, run, jump, head movement, blink, expression and hair, plus supported clips. Identify unsupported clips explicitly. |
| 11–12 · Integration | Open from Anime models. Edit two instances separately. Verify anatomy view, skeleton inspection, materials, undo, redo, reset, save, reload and GLB reimport. Confirm the other instance and canonical bytes stayed unchanged. |
| 13 · Validation | Attach the requested checks for this exact revision and the [human review](../standards/ART_DIRECTION.md). Record unresolved findings, exceptions, missing coverage and review status. |

## Shared implementation map

Resolve these paths in the Morphora checkout at the recorded revision. Reuse the existing systems and store only character-specific differences where practical.

- Body selection and asset resolution use `assets/registry.json` and `apps/creator/src/runtime/runtimeBridge.ts`.
- Head deformation, hair, eyes and blinking use `packages/character-assembler/src` and `packages/character-runtime`. Check the applicable portrait layout before using an atlas.
- Clay, sculpting and dependent refits use `apps/creator/src/mesh-sculpt`. Rendering uses `apps/creator/src/runtime/anime.ts` and `packages/material-system`.
- Fitting, rigging and export use `packages/cloth-engine`, `packages/rigging` and `packages/character-exporter`. Keep editable source, evaluated skin, visibility masks and collision shells distinct.

Follow the [maintainer workflow](MAINTAINER_WORKFLOW.md) for publication. A reference match, authoring record or technical pass never replaces the existing validation profile, human decision or signature.
