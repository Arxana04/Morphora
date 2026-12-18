# Public API

```ts
import { ClothEngine, display, readMorphora, verifyProfile } from '@character-studio/cloth-engine'

const state = readMorphora(instance, 'rest')
const body = new ClothEngine(state, true)
try {
  const waist = body.getMeasurement('waist')
  const waistCm = waist && display(waist, 'cm')
  const wrist = body.getLandmark('LeftHand')
  const sample = wrist && body.sampleSurface(wrist.position, {
    revision: body.profile.revision.shape,
    space: 'rest',
    regions: ['LeftForearm'],
    maxDistance: 0.08,
  })
  const checked = verifyProfile(JSON.stringify(body.profile), state)
} finally {
  body.dispose()
}
```

| Entry | Purpose |
|---|---|
| `readThree(input)`, `readMorphora(instance, pose, original)` | Read an explicit skin or assembler snapshot. The original flag uses the source mesh with current proportions and morphs. |
| `analyze(state, full)` | Create a profile. Full mode includes nonadjacent contact tests. |
| `revision(state)` | Derive topology, morph, sculpt, skeleton, pose and shape dependencies. |
| `mapBody(surface)` | Return region vertex lists, primary labels and secondary weights. |
| `getRegion`, `getJointRelationship`, `getLandmark`, `getMeasurement` | Look up available evidence by ID. Missing entries can be undefined. |
| `getCrossSection(origin, normal)` | Return all loops, open chains, branch counts and the selected contour. |
| `getSurfacePath(start, end, regions)` | Constrain edge traversal by region. Endpoints are raw vertex indices. |
| `getChangedRegions(previous)` | Compare positions on matching topology and body ID. |
| `sampleSurface(position, query)` | Constrain by revision, pose, distance, permitted regions and optional facing vector plus minimum dot product. Returns null if no face qualifies. |
| `surface.closestSurfacePoint`, `surface.occupancy`, `surface.bvh` | Low-level unfiltered triangle, sign and intersection queries. |
| `verifyProfile(json, state)` | Validate schema fields, check revision and compare the canonical JSON with a fresh calculation. Preserve serialization field order. |

A hit includes face index, barycentric coordinates where defined, normal, tangent frame, local bending estimate and sign status. The static BVH references every evaluated triangle without simplification. Maximum and p95 representation error relative to that input are exactly zero. This says nothing about missing anatomy, material thickness or anatomical accuracy. Sign requires a single closed, consistently wound, positive-volume indexed component with clean positional and contact scans and agreement of three ray parity votes. Both V2 skins remain unsigned.
