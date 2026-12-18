# Adding a humanoid

Register the exact version with the asset registry and provide a descriptor, explicit mesh list and canonical joint map. Keep the source buffers alive while the actor is in use. Provide full rest transforms for every intermediate node, including non-bone parents. The root supplies a single uniform display scale.

```ts
import { readThree, type BodyAdapter, type ThreeInput } from '@character-studio/cloth-engine'

const adapter: BodyAdapter<ThreeInput> = { read: readThree }
const state = adapter.read({
  descriptor: {
    bodyId: 'custom-humanoid', bodyRevision: '1.0.0',
    preset: 'tall', skeletonId: 'custom', fittingPose: 'authored rest',
    groups: { LeftForearm: validatedVertexIds },
    landmarks: { waist: [0, measuredWaistLevel, 0] },
  },
  sources: new Map([[skin, originalGeometry]]),
  root, locals: restMatrices, bindWorld: originalBindMatrices,
  bones: { Hips: pelvisNode, Spine: spineNode, Chest: thoraxNode },
  morphNames: ['shape'],
})
```

Group indices refer to concatenated primitives in insertion order. Supply evaluated landmarks in floor-normalized metres and regenerate them on incompatible changes. Use the keys in `anatomy.ts` for semantic roles. Authored positions override generated marks. Without metadata, mapped bone segments drive broad regions and geometric extrema refine landmarks. Supply a complete humanoid_v1 mapping to enable its hierarchy checks.

Run a complete audit, check bind residuals and joint alignment, compare the raw skin to its source and verify mask, pose and edit invariance before extending coverage. The synthetic fixture in `tests/unit/cloth-engine.test.ts` uses six independent primitives and renamed joints. It returns a torso measurement with the wrist unavailable. Its simplified rigid parts demonstrate mapping and partial support only.
