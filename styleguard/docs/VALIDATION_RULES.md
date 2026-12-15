# Interpreting a report

The asset hash is SHA-256 over submitted bytes. The metadata hash covers reserialized input JSON. Each report records the category standard and registered rule versions. Inspect the raw Khronos messages alongside the concise checks. A bounded secondary scan suppresses repeated low-severity diagnostics if the first scan truncates. An incomplete secondary scan blocks acceptance.

|Family|Observed evidence|
|---|---|
|file|Container bounds, embedded resources, required extensions, original Khronos diagnostics, VRM mappings|
|metadata|Strict sidecar schema, category and permitted profiles|
|geometry|Drawn vertices, triangles, primitives, components, coincident positions, normals, UV presence, degeneracy, world bounds and named position morphs|
|material|Material count, image sizes, alpha, metal, roughness, emission, extensions, normal maps and shared linear/sRGB slots. Threshold pairs mean maximum metallic and minimum roughness. Unlit and MToon do not use ordinary PBR thresholds.|
|rig|Attachment requirements, canonical ancestors, inverse bind availability, nonsingularity and four-influence skin weights|
|compatibility|Per-preset reference digest, matrix comparison and triangle-level BVH contacts with available skin, reference shorts and non-adjacent asset triangles|
|anatomy|[Preset measurements, garment sections and openings, head, face, foot and socket fit](ANATOMY.md). Missing skin limits clearance checks.|
|physics|Spring declarations, collider references and parameter bounds. [Motion tests](MOTION.md) add animated contacts, deformation, attachment and VRM simulation with `--motion`.|
|visual|Human review rubric and optional [six-view visual analysis](STYLE.md). The classifier needs a reviewed category model.|
|render|Six production views and six neutral geometry views when requested and structurally eligible|

Vertices are counted once per referenced index per draw. Seams can create multiple vertices at one point. Disconnected components can be intentional. A contact warning requires inspection, since contact can be deliberate. Surfaces absent from a base mesh cannot be tested. Different drivers may produce different PNG hashes.

`pass` indicates a completed rule. `skipped` identifies unavailable or inapplicable work. Missing required references generate both a blocking error and a skipped spatial check. `fail` has a severity and a correction. A warning leaves the technical gate open. Any failed error forces CHANGES_REQUIRED. Otherwise the technical outcome is PASS_TECHNICAL. StyleGuard also requires a subjective decision, so the overall outcome remains REVIEW_REQUIRED. Only a trusted reviewer service can issue APPROVED.

## Extend

Implement ValidationRule with a unique id, semantic version, description, supportedCategories and async validate(context). Return explicit issues with measured and expected values. For example:

```ts
import { Registry, validate } from '../packages/validator-core/index.ts'
import { issue, rule } from '../packages/shared-types/index.ts'
const registry = new Registry().register(rule('studio.layers', 'Report draws', c =>
  [issue('studio.layers.count', 'pass', 'Draws', c.surfaces.length)], ['hair']))
const result = await validate(input, registry)
```

Use one shared registry factory when adding project defaults. Change the relevant standards JSON, bump its version and add tests. The severity mapping uses issue IDs. It may promote warnings to errors. Blocking checks cannot be demoted. Register new category files in shared-types/standards.ts, update the category enum and visual rubric, and provide attachment rules. Production budgets require profiling first.
