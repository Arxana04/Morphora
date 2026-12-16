# Contributing

Export a self-contained GLB or supported VRM and a same-stem JSON sidecar following the [asset specification](docs/ASSET_SPECIFICATION.md). Keep filenames unique and use lowercase extensions.

Run `./bin.mjs validate path/to/asset.glb --render --report reports`. Inspect all 12 images and test every declared preset with `--reference`. Correct errors and explain intentional contacts and material exceptions. Submit model, metadata and licensing evidence together. Submit validator and policy changes separately.

Reviewers check provenance, category, coverage, [art direction](standards/ART_DIRECTION.md), exceptions and skipped tests. There are no automatic artistic approvals.

## Validator changes

Read the [architecture](docs/ARCHITECTURE.md) and [rules](docs/VALIDATION_RULES.md). Include a reproducible valid example and a counterexample. Run npm ci, npm run build, npm test and npm run test:browser from styleguard. Avoid personal information, secrets and unlicensed assets. Never execute contributor scripts.

## Repository administrators

The active workflow belongs at the repository root under .github/workflows/styleguard.yml. Install it on the protected default branch before accepting contributions. Require the StyleGuard workflow, fresh maintainer reviews and dismissal of stale approvals. Require owner review for workflows, standards and references. Configure the styleguard-review environment with designated reviewers, prevent self-review and disable bypasses. An environment name alone does not enforce reviewers. No PR job publishes assets. Follow the [release guide](docs/RELEASE.md) to prepare evidence from the submitted Git objects, sign a maintainer decision and publish it to a controlled local library. The separate manual candidate workflow packages the validator on the default branch.

Use the [contributor walkthrough](docs/CONTRIBUTOR_WORKFLOW.md) for Blender export and submission paths. Read [publication security](docs/PUBLICATION_SECURITY.md) before enabling community access and [testing](docs/TESTING.md) for the clean-checkout sequence.

Follow the [code of conduct](docs/CODE_OF_CONDUCT.md). Maintainers should record the evidence and decision using the [review procedure](docs/MAINTAINER_WORKFLOW.md).
