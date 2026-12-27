# Architecture

[Back to the plan](README.md)

## Shape of the system

```mermaid
flowchart TB
  subgraph UI["Shared studio: React and three.js"]
    Panels[Panels] --> Doc[Character document]
    View[Viewport] --> Doc
  end
  subgraph Core["Rust core"]
    Fit[Fitting]
    Mesh[Mesh and bake]
    Sim[Physics]
    Puppet[2D puppet]
    IO[Files]
  end
  Doc --> WASM[WebAssembly build] --> Core
  Doc --> Tauri[Mac app commands] --> Core
  Tauri --> Jobs[Job runner] --> Workers[AI workers in separate processes]
  Agent[Claude Code, Antigravity and other agents] --> MCP[Morphora MCP] --> Doc
  Core --> FFI[C library] --> Engines[Unity, Unreal, Godot]
```

## What runs where

This split avoids a trap. Sending thousands of moving vertices between a native process and a web view on every frame is
slow, so **anything that changes per frame runs inside the page**, on the Mac as well.

| Work | Website | Mac app |
| --- | --- | --- |
| Interface and viewport | three.js | The same code in the system web view |
| Live soft tissue, hair, puppet | Rust as WebAssembly | The same WebAssembly |
| Live high-resolution cloth | WebGPU when available | WebGPU when available |
| Fitting, remeshing, texture baking, export | Rust as WebAssembly in a worker | Native Rust on all cores, Metal through wgpu where measured to help |
| Offline physics bake | Short clips | Long clips at full quality |
| Large AI models | Not included | Separate local workers |
| Storage | Browser storage and downloaded files | Project folder with history |

Keep the WebGL2 renderer. WebGPU speeds up some work, and no feature may require it. A soft-tissue lattice has under
2,000 nodes a side, which a CPU can solve. The page uploads it as a small texture and the vertex shader bends the skin,
so tissue physics works everywhere the studio works today.

## Rust workspace

```text
crates/
  mo-core      units, ids, document types, migrations, errors
  mo-mesh      topology, search trees, distances, decimation, normals, UVs
  mo-rig       skeleton, joint limits, retargeting, weights, corrective shapes
  mo-fit       cameras, outline renderer, landmarks, measurements, template fitting
  mo-bake      picture projection, texture synthesis, normal maps, atlases
  mo-sim       soft tissue, springs, cloth, contact, bake to bones
  mo-puppet    2D meshes, parameters, deformers, springs, playback
  mo-io        GLB, VRM, Inochi2D, PSD, project files
  mo-jobs      job graph, cache, worker processes, progress, cancel   (native only)
  mo-wasm      browser bindings
  mo-ffi       C library for engines
  mo-cli       `morphora fit | bake | export | check | bench`
apps/desktop   Tauri 2 shell
workers/       one folder per AI model, each with a pinned environment
```

- `mo-core` through `mo-io` do no networking and no file access. They take bytes and return bytes, so they run in a
  browser and are easy to test.
- Randomness always takes a seed. The same input, seed and version give the same output on the same platform.
- `unsafe` code stays in `mo-ffi` and named SIMD modules, each with its own tests.
- Rust panics are caught at the boundary. The studio keeps the last good character and shows the failed job.

### Libraries

Versions seen on crates.io on 25 December 2026. Pin them in `Cargo.lock` and check again when work starts.

| Need | Choice | Note |
| --- | --- | --- |
| GPU compute | `wgpu` 31.0.1 | Metal on Mac, WebGPU in browsers |
| Linear algebra | `glam` 0.34.4, `faer` 0.24.4 | Small vectors and sparse solves |
| Threads | `rayon` 1.12.0 | Native. In browsers only on cross-origin isolated pages |
| Mesh compression | `meshopt` 0.7.0 | glTF compression and simplification |
| glTF reading | `gltf` 1.4.1 | Released May 2024. We write files ourselves and run the Khronos validator |
| PSD reading | `psd` 0.3.5 | Test masks, groups and blend modes early. Keep a TypeScript reader as fallback |
| UV unwrapping | Small binding to [xatlas](https://github.com/jpcy/xatlas) | The `xatlas-rs` crate dates from 2019 |
| Collision shapes | `parry3d` 0.31.1 | Queries only. Our own solvers do the physics |
| Browser bindings | Plain exported functions | `wasm-bindgen` 0.2.130 if the interface outgrows them |
| Mac shell | `tauri` 2.13.1 | |
| Local AI in Rust | `ort`, `candle` or `mlx-rs` | Only for small models. `ort` has no stable release yet |

**Considered and not chosen.** Bevy (0.20.1) and egui (0.38.1) are strong projects, but would need the studio, both
looks and all tools rebuilt. A native wgpu viewport can be reconsidered after phase 7 if measured frame rates call for it.

## Mac app

Tauri uses the system web view. Three points came up in research:

1. WebGPU is available in that web view from macOS 26. On macOS 15 it is missing.
2. One project reports that on macOS 26 `navigator.gpu` exists in a plain web view while requesting an adapter returns
   nothing, though Safari works on the same Mac.
3. The same project found that Tauri's own `tauri://` address blocked WebGPU, and that serving the app from a local
   address fixed it.

[Experiment S1](results/README.md#s1-studio-in-a-mac-window) tested points 2 and 3 on macOS 27.2.1. WebGPU worked from both
addresses, but `tauri://` had no shared memory, so no WebAssembly threads. **The app is served from a local address.**
There the studio ran at 60 frames a second. On older macOS versions it falls back to WebGL2, and heavy jobs still run
natively. Electron is not needed.

**Mac features.** Universal build, signed and notarised. Project files open from Finder. Heavy jobs yield to live editing.
Large jobs pause on low battery or high heat. The app checks free memory and disk space before starting a model and says
so plainly when a job will not fit.

## AI workers

The existing `packages/generators` already has the right rules: one job at a time, local requests only, no shell, pinned
versions. Extend it to a job graph.

```ts
interface WorkerManifest {
  id: string;                       // "hairdeck"
  revision: string;                 // exact commit
  weights: { url: string; sha256: string; bytes: number; license: string }[];
  minMemoryGB: number;              // measured by us
  platforms: ('macos-arm64' | 'linux-cuda' | 'windows-cuda')[];
  inputs: ArtifactKind[];
  outputs: ArtifactKind[];
  gatedLicenses?: string[];         // the user must accept these themselves
}
```

- Every result is cached under a hash of its inputs, settings and versions. Changing hair colour never regenerates a body.
- Progress, cancel, resume and a readable error are required for every worker.
- A result carries its origin: model, version, seed, source pictures and licence.
- One heavy model is loaded at a time. The runner ends the process afterwards so memory really returns.
- Nothing downloads until the user agrees to the size and the licence.

### By memory

| Mac | Local plan |
| --- | --- |
| 16 GB | Fitting, hair recipe, physics and puppets. Layer separation and image models only if experiment S4 shows they fit. For a generated 3D mesh, import one from any tool |
| 24 GB | Adds small image models. 3D generation is experimental |
| 32 GB or more | Adds Pixal3D through a local worker. AssetFurnace recommends 32 GB and reports about 6 minutes on a base M5 |
| 64 GB or more | Adds TRELLIS.2 and larger batches |

`trellis-silicon` asks for at least 24 GB, so TRELLIS.2 is not planned for 16 GB Macs. These rows are planning limits
until experiment S4 replaces them with measurements.

## Character document, version 2

Version 1 stays readable forever. Version 2 adds real units, confidence and new sections. Existing saves migrate
without changing how a character looks.

```jsonc
{
  "schemaVersion": 2,
  "identity": { "name": "Mira", "ageGroup": "adult", "source": "original" },
  "body": {
    "template": "female_base_v3",
    "height": { "cm": 168, "from": "user" },
    "measurements": {
      "chest.girth": { "cm": 91.2, "from": "picture", "confidence": 0.86, "range": [89.5, 93.0] },
      "chest.projection": { "cm": 8.4, "from": "picture", "confidence": 0.71, "range": [7.2, 9.6] },
      "hand.left.index.length": { "cm": 7.1, "from": "picture", "confidence": 0.64, "range": [6.7, 7.5] }
    },
    "detail": { "displacement": "artifact:sha256-…", "normal": "artifact:sha256-…" }
  },
  "physics": { "tissue": { "enabled": false, "regions": {} }, "hair": {}, "cloth": {} },
  "looks": { "anime": {}, "realistic": {} },
  "puppet": null,
  "evidence": [{ "picture": "artifact:sha256-…", "view": "front", "camera": {} }]
}
```

- `from` is `user`, `picture`, `generated`, `estimated` or `default`. A later fit never overwrites a `user` value.
- Zod remains the one source of truth. The build exports JSON Schema, generates the Rust types, and CI checks that both
  languages read and write the same sample files.
- A project is a `.morphora` file: a zip with `character.json`, pictures, textures and meshes. Files are named by hash.

## Moving code safely

1. Pick one function with clear inputs and outputs.
2. Save inputs and outputs from today's TypeScript as test cases.
3. Write the Rust version and run both on every case.
4. Ship behind a setting with the TypeScript as fallback.
5. Make Rust the default for one release, then remove the old code in its own pull request.

Tolerances follow [the runtime report](../RUNTIME_REPORT.md): 0.1 mm at rest and 0.5 mm in motion. If the Rust version
fails to load, the TypeScript version takes over.

**Order.** Soft tissue (new, nothing to replace), outline renderer and scoring, search and fitting, `cloth-engine`
analysis, hair springs, file writing.

## Performance budgets

All are *targets* on a 16 GB M2 at 1440 by 900, measured by `morphora bench` and stored with each release.

| Measure | Target |
| --- | --- |
| Studio with one character and all physics | 60 frames a second, 95th percentile frame at most 16.6 ms |
| Soft tissue, both sides, editing quality | At most 2.0 ms a frame |
| Soft tissue, game quality | At most 0.1 ms a frame |
| Hair, 60 chains | At most 1.0 ms |
| Real-time cloth, one garment | At most 4.0 ms |
| 2D puppet at 1080p | At most 3.0 ms |
| Slider to picture | At most 50 ms |
| Fitting round | At most 15 s |
| Rust code sent to the page before first use | 0 bytes. Load it when a feature needs it |
| Compressed size of each feature module | At most 1.5 MB |
| Memory for one character, website | At most 1.2 GB |

Browser threads need two response headers that GitHub Pages does not let us set. The website therefore ships a
single-threaded SIMD build first. Moving to a host with custom headers is a separate decision.

## Security and privacy

- API keys live in the macOS Keychain. On the website they stay in memory for the session unless the user saves them.
- Keys never enter projects, logs, exports or agent messages.
- Agents receive named tools and no shell. The bridge stays local with a token, as it is now.
- Imported PSD, GLB, VRM and puppet files are untrusted. Parsers have size limits and run under fuzz tests in CI.
- Model workers run with a limited folder and without network access once their weights are present.
