# Working in Morphora

## Start with the right branch

- Use short-lived feat/, fix/, asset/, docs/ or chore/ branches from origin/develop. Target develop for integration and main for releases.
- Check git status and the current branch first. Preserve unrelated work. Stage specific paths and keep source changes, generated assets and review evidence easy to inspect.
- Before retiring a branch, check both its commits and file differences. A newer timestamp alone cannot establish that changes were integrated.

## Keep the runtime and assets consistent

- Put editor controls in apps/creator, shared runtime behavior in packages and standalone validation in styleguard. Keep apps/playground usable independently.
- Check assets/registry.json, the creator runtime bridge and scripts/runtime-assets.ts before changing an asset path. Some review files are live development dependencies.
- Match the exact body revision, preset, bind matrices and available morphs. Keep garments modular and removable. Preserve the editable quad source, skeleton and existing animations.
- Distinguish render skin, visibility masks and modeled collision shells. Label estimates. Validate the exported mesh separately from the authoring cage.
- Keep legacy assets available for existing saves until migration and rollback have been tested. Never silently substitute a different revision.
- Keep developer inspectors out of production bundles. Verify a clean exit restores the character and camera.

## Verify a change

Run pnpm build, pnpm typecheck and pnpm test. For viewport work also run pnpm test:e2e after installing Playwright Chromium. Report failures and skipped checks. For asset changes follow styleguard/docs/MAINTAINER_WORKFLOW.md. Regenerate evidence from the exact candidate through the review process. Never hand-edit signatures or relax tests to accept a mismatch.

## Body analysis

For ClothEngine changes, follow [the validation guide](docs/cloth-engine/VALIDATION.md).
Preserve original primitive order and separate rest, live and masked geometry.
Regenerate the local tables from the candidate when changing measurements.
Keep the independent StyleGuard reference checks intact.
