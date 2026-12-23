# Notes for AI agents

## Driving the studio (MCP)

This repo ships an MCP server, `packages/morphora-mcp` (registered for Claude Code in `.mcp.json`).
It controls the studio the user has open in the browser; see its README for setup.

- Start with `morphora_status`. If the studio is not running, ask the user to run `pnpm dev:creator`
  and open http://localhost:5173 — do not try to start a browser yourself.
- Loop: `morphora_get_character` → `morphora_update_character` → `morphora_screenshot` → refine.
  Every update is one undo step; nothing is saved until `morphora_save`.
- Image → 3D: `morphora_get_reference_image` (returns the photo + a local file path) → build a
  self-contained GLB (e.g. with the img2threejs skill) → `morphora_import_model` → screenshot and
  adjust with `morphora_update_prop`.

- Pictures → character: `morphora_character_from_image` with `rounds: 3` repeats until the [match rules](docs/PHOTO_RULES.md) pass
  or it stops getting closer. Report the rules it missed. Never loosen a limit to make a result pass.

- Hair: `morphora_design_hair`, starting from the closest style, then check face, side and back views.
- Face: `morphora_shape_face`, -1..1 per slider. Set the few traits that make a character recognizable, then check face and side views.
- Clothing: `morphora_design_outfit`, piece by piece, then check front, side and back views.
- Pose: `morphora_pose`. Start from a library pose, hand shape or expression, then correct joints. `check` measures every movement.
- Motion: `morphora_play_motion` with a prompt, a `.npz` or a clip. Use `at` to inspect single moments.
  If text to motion is not set up, ask the user to run `pnpm motion:setup`.

## Working on the code

- `pnpm check` — typecheck (builds package types first) + unit tests. Run before finishing.
- `pnpm test:e2e` — Playwright against built apps (`pnpm build` first).
- Package sources live in `packages/*/src`; apps import their built `dist`, so run
  `pnpm build:packages` after changing a package if you typecheck an app on its own.
# Working in Morphora (contributor rules)

## StyleGuard

When the user says “StyleGuard”, apply the [Alex canonical inheritance standard](styleguard/standards/ALEX_CANONICAL_INHERITANCE.md), the [authoring guide](styleguard/instructions.md) and the applicable asset guides together. For a new character, follow the full pipeline through Anime models registration, editing, fitting, motion and export. Use the [character review record](styleguard/docs/CHARACTER_INHERITANCE.md) to track the exact foundation, customizations and evidence. For a component change, check its affected dependencies on the existing character. Honor the requested validation mode. Mark deferred testing **unverified**. Never inherit approval.

## Start with the right branch

- Keep only main and backup-main permanently. Run `pnpm setup:push` once per clone to install the local GitHub CLI hook. A normal `git push -u origin HEAD` from a temporary branch then opens its PR. Use `pnpm ship` to retry. GitHub Actions may lack permission to create PRs. The main history workflow merges passing, ready same-repository PRs, removes their unchanged source branches, and advances backup-main to the previous main tip. Never develop on backup-main.

- Use short-lived feat/, fix/, asset/, docs/ or chore/ branches from origin/main, and open every pull request into main. Never target develop or any other branch: the Target main workflow retargets such pull requests to main and opens one for any pushed branch that has none. `main` is what the website deploys.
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

Use pnpm for local development. Run pnpm dev from the repository root on port 5173 only.

Before opening any PR, including a draft, inspect the current CI workflows and run all applicable checks against the exact candidate. Run the full suites CI requires. Fix failures and rerun affected checks before opening the PR. If a required local check is blocked, report it and wait for an explicit waiver. Check any available push results before opening the PR and verify GitHub-only PR checks once they run.

Run pnpm build, pnpm typecheck and pnpm test. For viewport work also run pnpm test:e2e after installing Playwright Chromium. Report failures and skipped checks. For asset changes follow styleguard/docs/MAINTAINER_WORKFLOW.md. Regenerate evidence from the exact candidate through the review process. Never hand-edit signatures or relax tests to accept a mismatch.

## Body analysis

For ClothEngine changes, follow [the validation guide](docs/cloth-engine/VALIDATION.md).
Preserve original primitive order and separate rest, live and masked geometry.
Regenerate the local tables from the candidate when changing measurements.
Keep the independent StyleGuard reference checks intact.

## Interface iconography

Do not use sparkle symbols, sparkle icons or magic wands in any website, studio, developer tool or visual asset. Choose a task-specific icon instead.

## Anime model routing

- Confirm the series and generation before submitting. Ask if either is unclear. Never default to Studio cast, Classic or Naruto.
- Use review/anime/<series-slug>/v<generation>/<Id>.glb and a matching <Id>.json with the same ID and version major. Keep older generations intact. Existing studio-cast and CP9 paths are legacy dependencies only.
- Follow the StyleGuard maintainer workflow in an asset-only PR first. After merge, register the ID in that folder's roster.json and its explicit collection in apps/creator/src/animeModels/collections.ts. Use the series name followed by V and the generation number. Keep unrelated series separate.
- Update the preview allowlist, run node scripts/pin-preview-assets.mjs and verify the source and digest. Run the collection and fit tests and exercise every motion and collection switch before merging registration.
