# Phase 5 status

Version 0.5 adds a [standalone release and signed library workflow](docs/RELEASE.md). The contribution artifact maps staged blobs to source paths and commits. Publication rebuilds motion and render evidence from Git, requires an authorized review and installs a new version atomically. The local release command tests a clean installation. GitHub workflows still need a hosted run.

## Phase 4 foundation

Version 0.4 adds [local style analysis](docs/STYLE.md), isolated render pairs, CLIP prompt retrieval, DINOv2 view selection, signal measurements and downloadable review bundles. The supervised classifier trains per category with separate calibration and test splits. The repository currently lacks a human-labeled corpus. Classification abstains and artistic approval stays with maintainers.

## Phase 3 foundation

Version 0.3 adds [animated geometry and VRM spring testing](docs/MOTION.md). Select **Run motion tests** in the inspector or use the CLI with `--motion`. Each preset receives five source clips and five scripted tests. Reports and frame replay include triangle contacts, stretch, area collapse, attachment drift and spring evidence.

## Phase 2 foundation

Version 0.2 adds [static anatomical fit and clipping checks](docs/ANATOMY.md), per-preset evidence, a dashboard preset selector and a contact overlay. The CLI and browser report the same measurements. Tests exercise ten preset references, the five-preset shirt, intentionally intersecting geometry, hair and facial probes, hip and foot measurements, and incomplete scans.

## Phase 1 foundation

Implemented the TypeScript engine, 11 category policies, Node CLI, static reference checks, interactive dashboard, six-angle rendering, a maintainer signature verifier and a GitHub Actions gate. The sample shirt derives from Morphora's crew tee with unused zero-weight joint indices normalized. A synthetic VRM container exercises humanoid mapping and loading. Neither fixture represents artistic approval.

Local verification includes type checking, a Vite production build, Vitest acceptance cases, Playwright CLI/browser parity, GLB and VRM rendering, recursive mixed-result validation and a local Git collector smoke test. The workflow has not run on a hosted pull request. Repository rules and the review environment still require administrator setup.

## Limits

- Measurements use available skin primitives. Alex omits the torso beneath the garment. Missing surfaces cannot establish clearance. Contact may be intentional. Anya also lacks separate foot skin. Scalp and hairline checks are geometric estimates.
- No full VRM conformance claim. The v1 contract needs canonical joint names and hierarchy. Retargeting, arbitrary shader pipelines, compressed models and glTF packages are outside this release.
- Motion sampling can miss brief contacts. No cloth simulation or long-duration physics certification. Model prompt choices and image metrics cannot certify art direction.
- The standalone inspector uses fixed Three.js lighting and submitted materials including supported MToon features. It does not reproduce every creator runtime effect. Standard views use one selected reference per capture.
- Deployment, key provisioning, branch protection and licensing decisions remain with maintainers. No public deployment or automatic artistic approval is enabled.
