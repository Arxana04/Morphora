# Community readiness upgrade · 16 December 2026

The [baseline audit](STYLEGUARD_AUDIT.md) records evidence on e13ab4e. The six upgrade milestones are distinct from the original five implementation phases. Community release remains on hold.

## Milestone 1 · Foundation and security

- Added [inherited instructions](instructions.md), the morphora_anime_v1 profile, a digest of shared and category rules, human review criteria and instruction references on core findings. The preset, parent and socket parity tests check the standalone snapshot against the runtime definitions.
- A pinned inventory limits production previews to the four recorded legacy entries. Development-only work remains local. The PR collector checks both sides of renames, sidecar changes, sensitive paths, deletions and mixed code submissions. The protected reviewer settings and head-check enforcement require [administrator verification](docs/PUBLICATION_SECURITY.md).
- Approval requires present mandatory skin, complete required scans, current reference versions and the official policy. CLI captures record the dependencies, toolchain and requested backend. Browser approval remains unavailable.
- The Creator now waits for assembly before offering either GLB download. A delayed model regression exercises both controls. No character proportions, animation clips or lighting were changed.

## Milestone 2 · Initial measurements

The new [coverage audit](docs/ANATOMY.md) found all 26 required transforms and expected morph names on ten presets. All 180 shoulder rays missed labeled skin. Both bodies lack torso and pelvic coverage, and Anya lacks foot coverage. The source authoring files construct clothing in those regions. No inferred collision shell was substituted. Continuous licensed fittings, layer handling, masks, fit correction, armpit and fold analysis remain open.

Rims now report circumference, orientation and component identity. Separate sleeves are flagged for contextual inspection. Motion samples identify the maximum-stretch triangle and first collapsed triangle. The crew fixture produced 12 images and 525 samples with 30 of 50 runs flagged. Both lean cuffs measured 228 mm around and 8.4 degrees from the limb axis. This is diagnostic evidence only. The shirt remains ineligible for signing.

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
