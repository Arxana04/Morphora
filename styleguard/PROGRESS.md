# Community readiness upgrade · 16 December 2026

The [baseline audit](STYLEGUARD_AUDIT.md) records evidence on e13ab4e. The six upgrade milestones are distinct from the original five implementation phases. Community release remains on hold.

## Milestone 1 · Foundation and security

- Added [inherited instructions](instructions.md), the morphora_anime_v1 profile, a digest of shared and category rules, human review criteria and instruction references on core findings. The preset, parent and socket parity tests check the standalone snapshot against the runtime definitions.
- A pinned inventory limits production previews to the four recorded legacy entries. Development-only work remains local. The PR collector checks both sides of renames, sidecar changes, sensitive paths, deletions and mixed code submissions. The protected reviewer settings and head-check enforcement require [administrator verification](docs/PUBLICATION_SECURITY.md).
- Approval requires present mandatory skin, complete required scans, current reference versions and the official policy. CLI captures record the dependencies, toolchain and requested backend. Browser approval remains unavailable.
- The Creator now waits for assembly before offering either GLB download. A delayed model regression exercises both controls. No character proportions, animation clips or lighting were changed.

## Milestone 2 · Reference geometry and garment quality

Version 0.7 implements [fitting and inspection](docs/FITTING.md) with separate reference export, local garment correction, optional weight transfer and relaxation, sleeve and shoulder diagnostics, layered containment, render masks and fold inspection. The initial [hosted checks](https://github.com/Arxana04/Morphora/actions/runs/49765851950) passed for d8b71ba. The CLI and dashboard keep original skin and modeled contact evidence separate.

- The [source audit](docs/ANATOMY.md) found all 26 canonical transforms and expected morph names on ten presets. Original labeled skin missed all 180 shoulder rays. Torso and pelvic surfaces are absent and Anya lacks labeled feet. These source limitations still block shirt signing.
- All ten newly generated fitting GLBs passed glTF integrity checks. Each has 2,088 vertices, 4,172 triangles, one connected component, zero degenerate faces, zero invalid edges and zero rest self-contact pairs. The modeled shells returned all 180 shoulder hits and 120 complete circumferences. These modeled contours require anatomical review before promotion.
- The Lean crew fixture exposed a defect in a first projection attempt that introduced 335 self-contact pairs. The fitter now smooths displacements, limits local changes and rejects a regression of measured static contact. An unconstrained smoothing trial increased peak animated stretch to 11.219×. Limiting neighboring corrections and keeping 60% of source influence during optional relaxation removed sampled collapse and self-contact from the final trial.
- In the Lean trial with `--relax`, modeled crossings fell from 881 to 793, estimated affected area from 90,163 to 68,744 mm² and sampled depth from 32 to 28.8 mm. Exposed skin, self and shorts crossings remained zero at rest. In 105 motion samples the model had contact in every frame. There were 45 stretch flags, one frame each of exposed skin and shorts contact, zero self-contact frames and zero collapsed frames. Peak stretch was 6.133× versus 5.855× on the source. These results do not qualify the garment for replacement, masking or approval.
- Mask coverage uses conservative opaque triangle projections over the sampled poses. The assembler requires trusted preparation output and independent asset hashes. No masks are enabled on official assets. Multiple garments are inspected together at rest. Their coupled animated behavior, true seam intent, fine wall thickness and the physical cause of folds still need review.

### Milestone 2 verification

[Hosted verification of 474d16f](https://github.com/Arxana04/Morphora/actions/runs/49767110420) passed 12 runtime unit tests, three runtime browser tests, 47 validator tests and three StyleGuard browser tests. One optional vision test skipped. The standalone archive installed, rendered 12 previews and reproduced its checksum. The local build and all 47 validator tests passed. A separate local browser run timed out in the 95-second CLI subprocess during high system load. The rest of that local run was stopped. Hosted browser coverage passed independently.

The original five-preset crew run completed 525 samples without a truncated scan. It found 72 frames with exposed skin contact, five with shorts contact and 225 with excess stretch. All 525 had modeled intersections. The Lean trial rendered six production and six geometry views. Sleeve caps still appear high in profile and both underarms show indentations. The mask command refused this trial on the unmasked fitting check as intended. A two-garment stack with the intersecting control reported 8,064 garment crossing pairs and correctly withheld signed depth between the open garments. No official body, garment or registry entry was replaced.

The implementation is available for evaluation. Final acceptance still needs review of the modeled dimensions against an authoritative anatomical reference and a wearable trial that clears the required rest and motion checks.

## Milestones 3–6 · Pending

- Visual intelligence requires a licensed and independently reviewed corpus, contextual captures and held-out calibration. No real-world classifier accuracy has been established.
- Physics requires calibrated fabrics, corrective poses, selective cloth, adaptive tests and timing measurements. Read [fabric evidence](docs/FABRIC_PHYSICS.md).
- Product integration requires the contributor and authorized maintainer workspaces and a signed import path to promote library versions. The legacy freeze does not implement promotion.
- Production release requires independent security and browser checks, documented rights for each source, performance baselines, operational protection and verified release packaging.

## Verification record

Local builds, type checks, 11 runtime unit tests, 3 preview tests, 42 validator tests, 4 StyleGuard browser tests and 7 Python tests passed. The baseline and first upgraded runs exposed an intermittent export timeout. A [hosted rerun](https://github.com/Arxana04/Morphora/actions/runs/49648460803) completed the download and timed out at import. Hosted checks use separate jobs for the runtime and standalone candidate. The optional model inference test runs locally. Protected PR event behavior remains unverified.

The [hosted verification of 95fadba](https://github.com/Arxana04/Morphora/actions/runs/49649289474) passed both jobs after the delayed-load fix and a CI-only 240-second budget for the full Creator sequence, with individual actions capped at 30 seconds. GitHub ran 11 runtime unit tests, 3 preview tests, 42 validator tests and 3 browser tests. One optional browser inference test skipped. It also confirmed clean installation, twelve previews and an identical archive checksum after repacking. The branch run did not distribute artifacts. GitHub warned that checkout and setup-node v4 target an older action runtime. Review action upgrades before the next release.

The measured software-rendered browser baselines and probe protocol are recorded in the [audit](STYLEGUARD_AUDIT.md). A direct CLI run and a second independent preparation of the Git fixture agreed on every check and render hash. Missing surface evidence blocked eligibility. The [maintainer procedure](docs/MAINTAINER_WORKFLOW.md), [licensing inventory](docs/LICENSING.md) and [administrator checklist](docs/PUBLICATION_SECURITY.md) identify the remaining operational decisions.

## Earlier Phase 5 release

Version 0.5 adds a [standalone release and signed library workflow](docs/RELEASE.md). The contribution artifact maps staged blobs to source paths and commits. Publication rebuilds motion and render evidence from Git, requires an authorized review and installs a new version atomically. The local release command tests a clean installation.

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
