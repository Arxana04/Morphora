# Architecture

The validator-core package owns the registry and policy. The inspector screens resources, calls Khronos, decodes with glTF Transform WebIO and applies skinning, world transforms and morphs. Geometry, material, rig, anatomy, compatibility and physics modules inspect that context. Visual review and reporting are independent modules. All imports are local TypeScript source. Applications do not depend on the creator runtime.

## Integrate with an external TypeScript app

Use a bundler that resolves TypeScript and JSON imports. Run validation in a disposable worker with a deadline for untrusted files.

```ts
import { validate } from './styleguard/packages/validator-core/index.ts'
const result = await validate({
  bytes: new Uint8Array(await model.arrayBuffer()),
  filename: model.name,
  category: 'hair',
  metadata: JSON.parse(await sidecar.text()),
  loadReference: async gender => {
    const response = await fetch('/references/' + gender + '.glb')
    if (response.ok) return new Uint8Array(await response.arrayBuffer())
  }
})
```

The dashboard creates a fresh validation worker. The CLI launches a separate Node process per file, then optionally serves the built renderer to a private Playwright page via request interception. Both use standardized-renderer on one loaded scene. World transforms and material overrides remain separate. Orbit, visibility and wireframe controls run after capture. Camera views use azimuths 0, +90, −90, 180, +45 and −45 degrees, orthographic framing, 512 px square output, fixed light rig, fixed sRGB background and neutral pose. The optional three-vrm loader handles VRM materials. Ordinary GLBs retain their submitted Three.js materials.

## Reference updates

The two body GLBs in the parent repository are the current technical baselines. The catalog pins SHA-256, version, morphs, proportions and nominal heights. For standalone use place identical male.glb and female.glb in reference-assets/base-bodies. Run npm run prepare:assets. Only matching binaries are staged. For a new baseline, verify its license, review geometry, document the new rig and landmarks, update the catalog digest and version in a policy-only PR, and run regression tests. Landmarks are recomputed from the loaded skeleton. Preset tests use bind-space metres and body proportions before uniform display-height scaling.

The [motion validator](MOTION.md) uses a separate geometry-only Three.js scene with a VRM spring manager. The [visual analysis pipeline](STYLE.md) passes twelve isolated PNGs to a short-lived local Python process. Model installation and supervised calibration are separate offline operations. The CLI and local dashboard attach the same validated evidence to their reports.


## Release boundary

The Node-only library package reads Git blobs, launches the CLI, checks full motion coverage and binds the raw sidecar digest and source path and revision to the pending report. Signing adds the reviewer identifier to the signed payload. The publisher verifies the signature with an external policy and regenerates the entire bundle before installing a version. The dashboard has no access to signing or publication commands. See the [release guide](RELEASE.md).

## Versioned standards and deployment

The runtime owns the authoring values for presets and skeletons. Standalone validation keeps a portable snapshot. The root contract test compares all ten presets, the canonical parents and every socket. Treat a mismatch as a failed build. Update the generator inputs and snapshot in the same protected change. Material limits and the inspection light setup live under `styleguard/standards`. Creator lighting remains separate pending visual parity testing.

The runtime asset staging helper in `scripts/runtime-assets.ts` is shared by Creator and Playground builds. The development server can inspect experimental work. Preview servers use the built inventory. See [publication controls](PUBLICATION_SECURITY.md) before migrating a legacy version.
