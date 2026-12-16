# Releases and asset publication

The validator ships as a local source archive. Asset publication writes a separate versioned library on the maintainer's filesystem. Neither operation uploads to a registry or grants redistribution rights.

## Build a validator candidate

From the StyleGuard directory, use Node 24, npm, Git, Python 3 and Playwright Chromium.

```sh
npm ci
npx playwright install chromium
npm run release
cd release
shasum -a 256 -c styleguard-0.6.0.tar.gz.sha256
DEST=$(mktemp -d)
tar -xzf styleguard-0.6.0.tar.gz -C "$DEST"
cd "$DEST/styleguard-0.6.0"
shasum -a 256 -c SHA256SUMS
npm ci
npm run build
npm run dev
```

Use a trusted checksum source. The checksums detect changes and do not authenticate the publisher. Review the source inventory before sharing any build.

- `release:check` builds, type-checks and runs Vitest and Playwright including a disposable Git repository, temporary signing key and disposable registry. For optional vision coverage run `npm run setup:vision` and `npm run test:vision` before release. The browser's inference test skips without the local models.
- `release:pack` assembles source, tests, lockfile, fixtures, pinned body references, motion tracks and the upstream notice. Installed dependencies, model weights, training records, review bundles, registries and private keys stay outside the package. Sorted entries and normalized metadata make repeated builds reproducible on the same toolchain.
- `release` runs both steps and verifies the archive in a clean temporary directory with a fresh dependency install, build and twelve rendered previews. The manual **StyleGuard release candidate** workflow runs the runtime suites and repeats packaging on a trusted selected revision. Only the default branch uploads a short-lived candidate.

The package remains private. The owner must select the project's license and confirm redistribution rights for bundled assets before public distribution. The character-library notice covers its upstream materials.

## Prepare a contribution

Use a trusted validator checkout and a separate, trusted Git repository containing the submitted objects. Never run the contributor's checkout. The PR validation artifact contains `submission.json` mapping staged filenames to source paths, SHA-256 hashes and the submission and validator commits. Use the current reviewed PR head from the trusted Git host. A merge, rebase or update requires fresh review against the intended source revision.

The following example prepares the bundled test shirt from the parent repository. It stops at a pending decision. For a real submission set REPO, COMMIT and FILE to the approved source repository, full 40-character Git commit and repository-relative asset path. Use a fresh directory for every review.

```sh
npm run build
REPO=..
COMMIT=$(git -C "$REPO" rev-parse HEAD)
FILE=styleguard/fixtures/valid/crew.glb
mkdir -p reports
REVIEW="reports/crew-$COMMIT"
npm run library -- prepare --repo "$REPO" --commit "$COMMIT" --file "$FILE" --dir "$REVIEW"
```

The command reads the model and same-stem JSON directly from Git. It runs the trusted CLI with motion and renders. A successful preparation prints a review digest. Inspect the exact model, sidecar, license evidence, reference coverage, all 12 PNGs, exceptions, skipped checks and flagged samples in `report.json`. The renders use the first declared preset. Motion checks cover every declared preset. Review other fits interactively. Optional vision results and dashboard labels are advisory and excluded from this reproducible publication check.

Technical errors, stale standards, incomplete motion, missing mandatory fitting skin or incomplete required contact scans block publication. The sample shirt cannot be signed because the reference lacks torso skin. Resolve unexpected findings with the contributor. Prepare a new directory after any correction. Only a designated maintainer can accept the artistic result and any remaining warnings. Never sign fixtures or untrusted reports.

## Authorize and publish a real submission

An administrator provisions an Ed25519 key per reviewer. Keep private PEM files on the signing machine outside workspaces and runners. A trusted operator controls the registry and a separate policy JSON file containing only authorized public keys and accepted license identifiers. Example structure with a placeholder public key and illustrative license list follows.

```json
{
  "reviewers": {
    "reviewer-one": "-----BEGIN PUBLIC KEY-----\nREPLACE_WITH_PUBLIC_KEY\n-----END PUBLIC KEY-----\n"
  },
  "licenses": ["MIT"]
}
```

After completing the review, set DIGEST to the exact digest recorded during preparation. Set REVIEWER and KEY to the authorized identity and private PEM path. Run this command only on the signing machine.

```sh
npm run library -- approve --dir "$REVIEW" --commit "$COMMIT" --digest "$DIGEST" --reviewer "$REVIEWER" --key "$KEY"
```

Transfer the review directory including `approval.json` to the trusted operator. The publisher needs the public policy, a private writable registry and the same validator build and rendering environment. Independently confirm COMMIT against the protected review. Never accept a policy, registry location or expected commit from a submission.

```sh
npm run library -- publish --dir "$REVIEW" --commit "$COMMIT" --policy "$POLICY" --repo "$REPO" --registry "$REGISTRY"
npm run library -- verify --dir "$REGISTRY/$ASSET_ID/$VERSION" --commit "$COMMIT" --policy "$POLICY"
```

Publication verifies the Ed25519 decision, reviewer, exact sidecar and model, reference, all images and license allowlist. It regenerates the evidence from Git and compares the entire review digest, including the render hashes. Differences in Chromium, GPU output or rules may require repeating preparation and review in a matching environment. No comparison tolerance is applied. The signed inputs include the policy digest, lockfile digest, dependency versions, Node, Chromium, requested rendering backend and operating system release. Repeat review after any change to these inputs. Older 0.5 evidence requires fresh preparation.

A successful publish atomically installs a new `<asset id>/<version>` directory. Use the returned path for verification. The files include the original pending report, detached decision, derived `approved.json`, model, sidecar and PNGs. Verification checks the stored evidence against current policy without rerunning the renderer. Only consume verified entries. Protect registry writes through operating system permissions. To withdraw a release, remove it from distribution, quarantine its directory for audit and issue a reviewed new version. To revoke a key remove it from policy and reverify existing entries before serving them.
