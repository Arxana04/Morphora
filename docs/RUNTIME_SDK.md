# Morphora Runtime SDK • phases 0 and 1

## Integration audit

The SDK branch `feat/runtime-sdk-phase1` starts at `feat/anatomy-view-v2-integration@5045540`. That merge includes `origin/develop@c7fb45b` and 16 additional commits. Main was at `5dd6f9c`. The older StyleGuard branches were at `45b3124` and `131f92a`. No branch was retired. The worktree isolates active sculpt and cloth edits.

The authoritative **review** inputs for the tests are the following.

| Revision | Exact source |
|---|---|
| Alex 2.0.0, Lean | `review/alex-v2/creator-dev/male_base_v2.glb`, corrected alex-jaw-2.1, blended normals, _FACEZONE and attached hair |
| Alex outfit 2.0.0 | `review/alex-v2/upper-r1/models/crew_tee.glb` and `review/alex-v2/creator-dev/shorts.glb` |
| Alex motion | `review/alex-v2/creator-dev/Alex-motion.glb`, pinned separately and used only for clips |
| Anya 2.0.0, Slim | `assets/bodies/female/female_base_v2.glb`, shoulder alignment, arm correctives and painted eyelids |
| Anya hair 1.0.0 and outfit 2.0.0 | `assets/hair/anya_low_twins.glb` replaces the visible bob. The tee and shorts come from `assets/clothing/female/`. |

The [test record](runtime-validation.json) includes the exact input and output digests. The creator bridge resolves preview URLs, including the revised tops. The normal production build still serves only the four pinned legacy entries from `scripts/runtime-assets.ts`. It cannot substitute those files for missing V2 dependencies. The body, hairstyle, shader, masks, reference inventory and approval records were left intact.

The concurrent cloth branch advanced from `8c36055` to `1442dd0` during this work. The assembler reuses its BodyReference contract for unmasked source geometry, world bind matrices and adjusted local transforms. The cloth branch owns surface queries and measurements. The other checkout's sculpt workspace includes geometry revisions, layers, rig adaptation and persistence. There is no editor dependency in the SDK. Integrating the editors still requires connecting their revision data and checking merge overlap in the assembler.

## Architecture and ownership

```mermaid
flowchart TD
  C[Creator] --> R[character-runtime]
  P[Playground] --> R
  G[Three.js host] --> R
  R --> A[character-assembler]
  R --> I[GLB importer and Three adapter]
  A --> L[asset-registry and asset-loader]
  A --> H[rigging and material-system]
  C --> E[character-exporter]
  P --> E
  E --> A
  E --> B[GLB and optional manifest]
  B --> I
  B --> S[StyleGuard export checks]
  E --> T[shared-types schemas]
  I --> T
  L --> T
```

The graph shows package dependencies and data flow. The importer lives in character-runtime. The assembler owns existing facial animation, spring hair, visibility masks and pose correctives. The SDK uses Three's AnimationMixer. The protected anime renderer remains in Creator. The schema and cloth interfaces in shared-types have no Three dependency. New adapters must validate the same descriptor, map axes and joint aliases, preserve inverse binds, indexed channels and independent components, and verify the same world-space tests.

## Loading and ownership

Build the workspace with `pnpm build`. See the [standalone TypeScript example](../packages/character-runtime/examples/standalone.ts). An application with workspace dependencies installed can use the following.

```ts
import { Morphora } from '@character-studio/character-runtime';

const character = await Morphora.load({ manifest, glb });
scene.add(character.object3D);
if (character.animations.some(c => c.name === 'Idle')) character.play('Idle');
// In the existing frame loop
character.update(deltaSeconds);
// On removal
character.dispose();
```

Inputs include an ArrayBuffer, Uint8Array, Blob or File, a pair of parsed manifest and GLB bytes, or an HTTPS URL with an independently trusted SHA-256 pin supplied by the host as `{url, sha256}`. Only pass URLs authorized by your host. Redirects and credentials are disabled. An embedded hash or user-supplied sidecar only checks consistency. Inspect `validationReport.integrity`. A bare GLB can have no Morphora metadata.

Each call owns a scene, skeletons, boneMap, meshes, materials, animations, mixer, morphTargets, attachments, capabilities, optional metadata and validationReport. Use `getBone`, `getSocket`, `getMorph` and `setMorph`. Playback offers `play`, `pause`, `resume`, `stop`, `crossFade`, `setAnimationSpeed`, `resetPose` and `update`. Select an existing clip by name. There is no internal frame loop. Root translation stays on its authored track. Reset restores neutral transforms and persistent controls. Disposal removes the root, uncaches the mixer and releases the instance's resources. The separate assembly loader reference-counts shared templates.

Playground accepts one GLB and optionally a matching manifest selected together. Use Pair for inspection. For a matched comparison, disable effects and turntable, reset pose, and alternate Original and Imported in the same camera. Arbitrary uploads do not imply a matched source. Playback is on Imported. Standard material rendering cannot establish parity with Creator's anime profile.

## Format 1.0.0

The executable [schema](../packages/shared-types/src/portable.ts) defines `manifest.json` as `{character, files: {"character.glb": sha256}}`. The same character descriptor appears on a GLB node in extras.morphora. The sidecar digest avoids a circular self-hash. Both representations must agree. Unknown versions fail. A trusted caller may explicitly transform old input using `migrateManifest` and the result must pass the current schema. There are no automatic migrations from an earlier portable version.

The descriptor carries ID, name, version range, body reference, preset, proportions, controls, skeleton aliases, sockets, components, material and texture inventory, clip names, facial and physics profiles, provenance and capabilities. Meters, +Y up, +Z forward, +X character left, floor root and fitted neutral A-pose are canonical. The GLB carries actual material assignments, texture pixels, bind matrices, morph deltas, influences, animation curves and attachment transforms. Skinned meshes are scene roots. Their extras.component identifies the owning slot. Zero-weight joint lanes use index zero. No bone-count assumption is needed. Versioned descriptors require humanoid_v1. Standard skinned files can have other joint layouts.

Export clones the live instance, restores fitted local transforms and rest hair, neutralizes transient eyelids and pose correctives, and removes editor-only objects. Helpers added by extensions must use `userData.editorOnly=true`. Keep transient overlays outside the character root. Sculpt data uses a conservative topology identifier pinned to the exact source bytes. Supply sparse, meter-valued offsets against that revision and an already evaluated geometry copy. Runtime never reapplies offsets or bakes live morphs. Vertex count, original index order and delta bounds are checked. A topology edit requires explicit remapping. The optional landmarks, fitting references and collision revision describe authoring context. Visibility masks only remove render faces. They do not redefine collision geometry. Clay, diagnostic skin views and undo history belong to the editor.

The default export is explicitly labeled review. A production request fails closed on review inputs, editable sculpts or absent verification. The trusted host must use the signed StyleGuard library verifier to establish its approval lookup before passing an approved callback. Never use package claims as an approval lookup. A technical pass cannot grant visual approval.

FitRequestV1 and ClothServiceV1 describe measured bodies, skin data, anchors, layers, proxy references, corrective channels, sculpt state and fabric. No second fitting engine runs here. The importer checks the declared fit against the rig and body digest and reports missing fitting services. Existing fitted shapes and authored pose drivers are usable. Dynamic cloth stays external.

The renderer contract preserves a versioned anime profile, ramps, ink widths and colors, face mask, portrait, shadow and light behavior identifiers. The protected renderer is the reference for skin, face, eyes, hair and clothing. Only standard GLB materials render in the portable adapter. Package scripts and shaders are never installed.

## Input boundaries

Supported inputs use one binary glTF 2 scene, embedded triangle skins, explicit accessors, PNG textures and ordinary TRS and weight tracks. Headless PNG decoding supports non-interlaced RGB and RGBA at eight bits. External references, sparse accessors, compression, arbitrary extensions, cubic quaternion interpolation and unskinned scenes are outside this subset. The loader validates before Three decodes. It checks finite values, hierarchy, resource budgets, Khronos findings, clip bindings and declared capabilities. Limits include 50 MiB GLB, 1 MiB JSON, depth 32, 128 meshes, 500,000 vertices, 250,000 triangles, 512 unique joints, 128 targets per primitive, 2,048 animation channels and 4,096 pixels per image dimension. Extremely large delta sets need a future binary representation.

The reserved future `CharacterName.morphora.zip` layout includes manifest.json and character.glb. Optional configuration files are character, materials, rendering, animations and physics JSON. Optional assets subdirectories are textures, garments, hair and accessories. Optional metadata files are integrity, compatibility and validation JSON. Omit empty directories and embedded duplicates. A future archive reader must enforce normalized relative paths, unique entries, no links, no executable content and bounded entry counts, compression ratios and expanded bytes. ZIP loading is unavailable.

## Verification

Install dependencies with `pnpm install --frozen-lockfile` and `npm ci` in styleguard. Install Chromium with `pnpm exec playwright install chromium`. Run `pnpm build`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, then `pnpm test:sdk`. Run `npm run build` and `npm test` in styleguard. The SDK test creates review-only GLBs with a deliberate 1 mm single-vertex sculpt and matching manifests under test-results/runtime. Playwright clears that directory on subsequent E2E runs. The [implementation report](RUNTIME_REPORT.md) describes acceptance and limitations.
