# Publication security

## Trusted inputs

The release operator chooses a protected Git revision, approved profile, public key policy and private registry location. Review evidence includes the source commit, exact model and sidecar digests, validation profile, catalog, animation and standard fingerprints, full motion runs, toolchain and twelve PNG hashes. Any change requires preparing the bundle again. Keep the signing key on the review machine outside the project. Revalidate the reviewed objects before promotion. The browser, PR jobs, downloaded labels and repository metadata have no signing authority.

## Repository controls

At the baseline audit, GitHub reported `main` unprotected, no required contexts and no environments. Merging a workflow or CODEOWNERS cannot activate those settings. Before accepting public submissions a repository administrator should:

1. Require a pull request for changes to main, current review of the latest push and dismissal of stale reviews. Require code-owner review for protected files. Verify the owner in `.github/CODEOWNERS` has write access and add an independent maintainer where self-review would leave no eligible reviewer.
2. Block deletions, force pushes and direct pushes to main. Restrict bypass actors. Require the trusted StyleGuard **required** job on the intended PR revision. Verify the check actually targets the revision in the repository settings. A base-context run alone is insufficient evidence of enforcement on the head commit.
3. Create the `styleguard-review` environment with authorized reviewers, prevent self-review and disable administrative bypass. Keep it free of signing credentials. Exercise an unapproved PR and a subsequent push to confirm the gate waits again.
4. Keep the base workflow and validator on a protected branch. Restrict Actions write permissions and review any dependency or runner changes separately. Run manual build jobs only on trusted revisions. Never dispatch a release on submission code.
5. Confirm a registry edit, model replacement and metadata deletion fail, a rename reruns validation and a policy-only change requires an independent reviewer. Review the submission manifest and the exact head SHA. Record the run links and settings before enabling distribution.

## Runtime boundary

`assets/registry.json` is the local legacy and development catalog. The production builds of Creator and Playground filter temporary development records, check the serialized remaining manifest and all listed model and thumbnail bytes against `standards/legacy-inventory.json`, and copy only those pinned assets. Preview serves the built copy. The companion `assets/library-provenance.json` declares the legacy channel.

The builds also stage a **preview channel**: every `temporary_dev` record and the Alex V2 preview files, pinned by SHA-256 in `standards/preview-inventory.json` (regenerate it with `node scripts/pin-preview-assets.mjs`). The build fails if a record or file differs from its pin. Preview assets stay `temporary_dev`, so the studio labels them as in review. They are not StyleGuard approvals, and they never replace a legacy file. Developers can still use private variants with the development server. Keep it local.

This inventory freezes four legacy entries and grants no artistic approvals. Changing the inventory is a policy change. The PR collector blocks direct runtime asset and local publication-directory edits. Do not add new assets to the legacy inventory to work around the check. To migrate a legacy asset, author a separate submission with a sidecar, obtain current evidence and authorization through the [release workflow](RELEASE.md), and retain its old record until the verified registry adapter supports the category. Automatic import of signed publications into the Creator is pending. Until then, keep approved versions in the controlled local registry. Never deploy development assets or an edited distribution directory.
