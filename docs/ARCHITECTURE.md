# Character Studio — Phase 1 Architecture

## 1. Overview

Character Studio is a modular, asset-driven 3D anime character creation workspace built around a strict separation between **authoring UI** (`apps/creator`) and **character reconstruction runtime** (`packages/character-runtime`).

```text
apps/creator ──────┐
                   ├──► @character-studio/character-runtime
apps/playground ───┘        │
                            ├──► @character-studio/character-assembler
                            │       ├──► @character-studio/asset-loader
                            │       ├──► @character-studio/asset-registry
                            │       ├──► @character-studio/rigging
                            │       └──► @character-studio/material-system
                            └──► @character-studio/character-exporter
                                    │
                                    ▼
                        @character-studio/shared-types (Zod schemas & contracts)
```

## 2. Package Responsibilities

| Package | Responsibility |
|---|---|
| `@character-studio/shared-types` | Canonical TypeScript interfaces, Zod schemas (`CharacterConfig`, `AssetMetadata`, `BodyPreset`), security bounds, and schema migration helpers. |
| `@character-studio/rigging` | `humanoid_v1` skeleton specification, bone-name alias mapping, rig validation, bind-pose checks, skeletal proportion adjustments, and attachment socket resolution. |
| `@character-studio/asset-registry` | Data-driven asset catalog loader, gender/preset compatibility filtering, version resolution, and registry integrity validation. |
| `@character-studio/asset-loader` | Reference-counted `GLTFLoader` wrapper with caching, request cancellation (`AbortSignal`), security bounds enforcement, morph discovery, and safe resource disposal. |
| `@character-studio/material-system` | Skin tone application, material parameter validation, inspection material overrides (wireframe), and texture memory estimation. |
| `@character-studio/character-assembler` | Deterministic assembly of modular skinned & rigid attachments onto a canonical `humanoid_v1` root, morph target binding, height & proportion transforms, and cleanup. |
| `@character-studio/character-exporter` | Clean pose GLB/glTF 2.0 export (`GLTFExporter`), editor-object stripping, JSON export/import validation, and round-trip verification helpers. |
| `@character-studio/character-runtime` | High-level `spawnCharacter({ config, position })` API shared identically by `apps/creator`, `apps/playground`, and external games. |

## 3. Editor vs. Runtime Separation

- **Editor (`apps/creator`)**: Owns Zustand undo/redo history, UI panels, viewport lighting/camera presets, IndexedDB character storage, and user interactions. Never constructs meshes or binds skin weights directly.
- **Runtime (`packages/character-runtime`)**: Owns Three.js scene graph assembly, GLB loading, skeleton binding, morph application, and resource disposal from an immutable `CharacterConfig`.

## 4. Resource Ownership & Disposal

- Loaded source `GLTF` templates are cached in `@character-studio/asset-loader` with an active instance reference count.
- `CharacterAssembler` clones skeletons using `SkeletonUtils.clone` and tracks cloned materials/geometries per `CharacterInstance`.
- Switching body presets or genders uses an incrementing request generation token (`AbortController`) to discard stale async loads before mutating the scene.
- Disposing a `CharacterInstance` releases cloned materials and decrements template reference counts without evicting resources still referenced by another live character.

## Universal ClothEngine

The assembler captures the original skin primitives and adjusted rest matrices.
The [cloth-engine package](cloth-engine/ARCHITECTURE.md) evaluates a snapshot
on request. Creator loads its inspection panel and worker in development.
The package has no UI dependency. See [local validation](cloth-engine/VALIDATION.md)
for the independent StyleGuard checks.
