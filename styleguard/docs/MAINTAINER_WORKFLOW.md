# Maintainer review

For character work, inspect the [inheritance record](CHARACTER_INHERITANCE.md) against the [Alex standard](../standards/ALEX_CANONICAL_INHERITANCE.md). Verify the exact foundation and candidate independently. Treat deferred checks as unverified and request missing evidence before approval.

Use the [publication security checklist](PUBLICATION_SECURITY.md) before enabling contributions. A repository review, training label and signed asset approval serve different purposes.

1. **Identify the revision.** Confirm the head commit independently. Check the submission manifest, source, contributor rights and license, hashes and claimed categories. Stop if the reviewer controls the submission or provenance is unclear.
2. **Prepare evidence.** Follow [release commands](RELEASE.md) using a trusted build. Retain the digest. Review the actual sidecar, GLB or VRM, all production and neutral images, preset changes, animation evidence and exceptions. Keep personal and experimental assets outside the publication registry.
3. **Classify findings.** For every [art criterion](../standards/ART_DIRECTION.md), record the view, observable issue, requested result and rationale. Record a timestamp and triangle or draw identifier when available. Require new evidence for skipped mandatory checks. Label possible causes as hypotheses. Never sign a technical failure.
4. **Request changes or reject.** Record the decision in the restricted review log with reviewer identity, timestamp, source revision and digest. A correction needs a new revision and full revalidation. Never convert rejected submissions to training data without permission and a separate verified label.
5. **Accept and verify.** Only an authorized reviewer may sign the recorded digest. The publisher independently checks policy and rebuilds the evidence. Preserve the original report, receipt, approved report and release identifier. Verify with the current key policy before consumption. No web client is authorized to sign.
6. **Withdraw.** Quarantine the released version, stop distribution and document the reason and affected versions. Revoke compromised keys and reverify all affected entries. Keep the audit record. A replacement gets a new version.

This is an operator procedure. The shared queue, rejection log service, automated withdrawals and controlled Creator import remain future work.
