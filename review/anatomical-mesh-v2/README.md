# Anatomical mesh V2 · Phase 1 review

Use Developer Mesh Sculpt → Anatomy → Quad refinement. Start with a V2 body, choose regions and resolution, then create the candidate. History restarts at this boundary. Save the source preset first. To reopen a refined preset, recreate the same region and level selection before loading it.

[Alex comparison](alex.png) · [Alex density](alex.svg) · [Anya density](anya.svg)

## Sources and limits

The source of connectivity is review/{alex,anya}-v2/cage.obj. The audit verifies both triangles of each authored quad against the skin primitive, allowing either diagonal. It remaps the region table by its source offset. The baseline is the creator-dev Alex V2 or registered Anya V2 GLB. The generators and source assets remain unchanged.

| Body | OBJ vertices | OBJ quads | Verified quads | Runtime vertices | Runtime triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alex | 5,232 | 5,230 | 5,230 | 7,509 | 14,769 |
| Anya | 4,792 | 4,790 | 2,618 | 7,065 | 13,784 |

Only verified faces in the seven supported regions are eligible. Anya has partial coverage. The group labels and chest/back/abdomen partitions are coarse. This pass adds density within authored loops. It does not redirect existing edge flow. The heatmaps use mean incident edge length. The JSON files include min/mean/max statistics. Coincident positions estimate welding and can include non-UV duplicates.

## Migration and evaluation

Level 0 retains the original index buffer. Levels 1 and 2 use bilinear quad subdivision with shared edge stencils and triangulated transitions on the unselected side. Parent IDs precede children. New attributes, morph deltas, layer vectors and paint masks follow the same stencils. Skin influences accumulate by joint before top-four normalization. The body reference remains immutable. ClothEngine uses a per-editable-geometry rest surface. Fingerprints and the revision recipe must match on replay. Stored source snapshots remain valid on the original topology.

The demonstration uses disposable sessions and the same deformation, fitting and export paths as the editor. The 16-panel sheet uses CPU-evaluated posed meshes. Wireframes show runtime triangles. The displacement map uses warm colors for forward offsets and cool colors for backward offsets. Raking light isolates surface shading. The last row shows the refitted clothing. This is a diagnostic render, not an additional runtime shader.

See Alex-metrics.json and Anya-metrics.json for validation and local elapsed milliseconds. The interval includes baseline capture, pose changes, migration, validation setup and candidate creation. It is not a frame-rate measurement. Anya's original collinear triangles are reported separately.

## Remaining review

The refined mesh is used directly when applied. There is no independent lower-resolution playback bake. Resolution changes start from the base and do not resample a finished fine sculpt downward. A dedicated attachment remapper, explicit joint-loop audit, independent crease maps, complete motion and wardrobe coverage, and performance approval remain outstanding. Existing rig corrections and garment adaptation are reused. No new archetype or canonical body approval is included.

## Reproduce

```sh
node scripts/audit-sculpt.mjs
MESH_REVIEW=/tmp pnpm exec vitest run tests/unit/mesh-sculpt.test.ts -t 'Quad authoring'
node scripts/render-sculpt-review.mjs /tmp
```
