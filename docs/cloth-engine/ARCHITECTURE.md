# Data flow

```mermaid
flowchart LR
  Registry --> Loader --> Assembler
  Assembler --> Renderer
  Assembler --> Exporter
  Assembler -->|original skin and adjusted local transforms| Adapter
  Sculpt -->|isolated bind positions| Adapter
  External -->|declared primitives and mapped joints| Adapter
  Adapter -->|BodyState| Scheduler
  Scheduler --> Worker
  Worker --> Surface
  Surface -->|triangle BVH| Queries
  Surface --> Anatomy --> Profile
  Profile --> Inspector
  Registry -->|independent original assets| StyleGuard
```

The assembler owns each character instance. It captures skin references before attaching garments, bind transforms before proportion edits and adjusted locals before playback. BodyVisibility changes render indices on clones. The exporter still reads the live character through its existing export path.

The adapter copies evaluated numbers into typed arrays and preserves the primitive offsets. A snapshot is owned by its consumer. Treat all its arrays as immutable. The numerical code uses Three math, three-mesh-bvh, Zod and rigging constants. No engine code imports Creator or StyleGuard. A direct `ClothEngine` holds its own snapshot and index. The worker returns a serializable profile and releases its temporary index.

Dependencies for future consumers are the shape revision, pose, required region set and confidence requirements. Reject stale results even if the preset name is unchanged. The local fingerprints are noncryptographic change detectors. Use the SHA-256 of the exact input file for independent evidence. The browser cannot authorize a reference update.
