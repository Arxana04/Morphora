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

## Working on the code

- `pnpm check` — typecheck (builds package types first) + unit tests. Run before finishing.
- `pnpm test:e2e` — Playwright against built apps (`pnpm build` first).
- Package sources live in `packages/*/src`; apps import their built `dist`, so run
  `pnpm build:packages` after changing a package if you typecheck an app on its own.
