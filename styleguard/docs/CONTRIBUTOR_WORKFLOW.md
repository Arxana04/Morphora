# Contributor workflow

1. Read the [authoring guide](../instructions.md), choose a category and document the intended silhouette, fit and exceptions. In Blender import the pinned reference after `npm run prepare:assets`. Inspect the appropriate file in `public/references` and compare its morphs with the [catalog](../reference-assets/base-bodies/catalog.json). Keep it outside the export selection.
2. Use [humanoid_v1](../standards/rig.standard.json) and the [material profiles](../standards/material.standard.json). A material pair gives maximum metallic factor and minimum roughness. Export selected parts as embedded GLB with skin, UVs and morph names preserved. Reimport into an empty scene and check rest scale, bone names and normals.
3. Copy the structure of [crew.json](../fixtures/valid/crew.json) and replace its identity, attribution, license and actual capabilities. Use the same stem as the model. Keep originals and corrections in separate revisions.
4. Run `npm run dev` from StyleGuard and drop the pair into the inspector. Inspect each declared preset, both galleries, motion and contact markers. Optional local vision is advisory. Save the JSON and record exact times and mesh IDs for any unresolved contact. Read the instruction path in a finding before revising.
5. Add the pair, provenance, references you may share and review notes under `submissions/<id>/`. Submit these separately from executable code, policy, workflows and runtime libraries. A change to either file requires new evidence. A technical pass gives no right to publish.

The crew fixture is a diagnostic example. The intersecting fixture demonstrates contact evidence. Neither is a human-reviewed training label.
