# Submission contract v1

Pair `name.glb` or `name.vrm` with `name.json`. Use the [sample](../fixtures/valid/crew.json) and [Zod schema](../packages/shared-types/index.ts). Additional keys are rejected. All geometry must be embedded triangle lists, with glTF coordinates in metres, Y up and the character facing +Z. No URI resources, compression, instancing or texture formats other than embedded PNG and JPEG in v1.

|Field|Contract|
|---|---|
|schemaVersion, id, name, version|Integer 1, 1–80 ASCII letters/digits/underscore/hyphen, nonempty label, three numeric version components|
|category|body, head, face, eyes, eyebrows, hair, upper-clothing, lower-clothing, footwear, accessory, weapon|
|bodyTypes|One to ten distinct [preset IDs](../reference-assets/base-bodies/catalog.json). Each requires a pinned reference.|
|skeleton|humanoid_v1. Use [canonical names and joint hierarchy](../standards/rig.standard.json).|
|sockets|One approved socket for rigid parts authored relative to the socket origin. Use an empty list for skinned garments in body space.|
|materialProfile|skin, hair, eyes, fabric, leather, metal, transparent, emissive or mixed, subject to the category standard|
|materialProfiles|For mixed assets, map actual glTF material names to individual profiles. Unnamed materials use material-0, material-1 and so on.|
|physicsProfile|none or spring-bone. A spring declaration needs matching extension data.|
|requiredMorphs|Distinct names of POSITION morphs exported in mesh extras.targetNames|
|contributor, source, license|Nonempty strings. Maintainers must verify rights and attribution.|
|exceptions|Optional mapping of exact material names to justifications. A material exception triggers review. It never grants approval.|

Use a complete humanoid skin on bodies and deformable garments. Each skinned vertex must have up to four normalized influences. The rig comparison uses local canonical joint names and world rest matrices including scale and orientation, plus inverse binds. No automatic retargeting. VRM 0.x and 1.x inspection covers metadata, mapped human bones and basic spring fields. VRM support is limited to this project's conventions and Three.js loader support. A syntactically valid standalone VRM may require rebinding.

The CLI and browser do not treat names, declared material profiles or author-provided body compatibility as evidence by themselves.
