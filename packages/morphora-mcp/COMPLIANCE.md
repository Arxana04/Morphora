# Morphora MCP directory review

Baseline `2825590` on origin/main. This is a source and local execution review. The original auditor's executable, environment and failure transcript were unavailable.

## Findings and changes

- The original studio test asserted 23 tools. A separate 2D Live server exposed a single job-scoped reader. Combining the two would give the drawing assistant studio access. Both entry points remain isolated. The main server now has a 24th tool for offline capabilities.
- Original annotations were partial. Getting a reference creates a new file, a screenshot can change the camera, and planning can persist a new brief. The server checks all four hints at registration. Public method names match the handler keys. The tool name union previously covered only 13 main tools.
- JSON-RPC dispatch previously trusted the client to respect input schemas. The server now validates the schema vocabulary used here before dispatch, ignores calls without request IDs and limits line size. Browser commands still enforce domain rules and user approvals. The bridge command list omitted sheet_job, so polling and completion could fail silently. It now routes to reportJob.
- Files previously needed only an absolute path and extension. Tool-selected paths are scoped to the operator's workspace. Reads use bounded handles. Exports reject links and check the descriptor before truncating. Use a private workspace with trusted parent directories. Path checks alone cannot defend against an adversarial local process concurrently replacing parent directories.
- Subprocesses inherited the parent environment. Some error paths included provider text and stderr. Shared execution now checks resolved programs, uses argument arrays with shell disabled, limits the environment and output, and escalates termination on timeout or abort. POSIX process groups include descendants. Windows tree cleanup and live signed-in providers remain unverified. The CLI and its installation are trusted code and can access the user's files.
- Authentication was already token-based. Existing quotas, one-at-a-time generation and sheet retry checks remain. The authenticated bridge now also limits requests per minute. Same-origin browser routes are separate. Do not expose the development bridge publicly.
- The repository-relative launch path depends on the client's working directory. The private package has no published install target. An HTTP probe cannot initialize this stdio server. These are potential connection failures. The external auditor's exact failure remains unknown.

## Registration and effects

Each row names the actual method, with the common `morphora_` prefix shown. Methods live in
`lib/mcp-server.mjs#createToolHandlers` except the last four in `lib/sheet-tools.mjs#sheetHandlers`.
The tissue schema lives in `lib/tissue-tool.mjs`. Commands route via bridge-client, bridge dispatch and
`apps/creator/src/agent/commands.ts` or `apps/creator/src/sheets/commands.ts`.
Read-only and idempotent refer to user-visible state, excluding request accounting, session presence and activity logs.
Each hint covers the full range of valid calls. A read mode on a write tool does not make the tool read-only.

| Tool and handler | Command or execution path | Read only | Destructive | Open world | Idempotent |
| --- | --- | --- | --- | --- | --- |
| `morphora_capabilities` | Local constants and tool list | true | false | false | true |
| `morphora_status` | GET /health | true | false | false | true |
| `morphora_get_character` | get_state | true | false | false | true |
| `morphora_list_assets` | list_assets for current body | true | false | false | true |
| `morphora_update_character` | update_character, grouped edit | false | true | false | false |
| `morphora_history` | history, move undo cursor | false | true | false | false |
| `morphora_save` | save, persist library record | false | true | false | false |
| `morphora_screenshot` | screenshot, optional camera change | false | false | false | false |
| `morphora_set_reference_image` | upload → set_reference_image, replace photos | false | true | false | false |
| `morphora_get_reference_image` | get_reference_image → fresh private file | false | false | false | false |
| `morphora_character_from_image` | optional uploads → set_reference_image → character_from_image, possible Google model downloads | false | true | true | false |
| `morphora_import_model` | upload → import_model, add session prop | false | false | false | false |
| `morphora_update_prop` | update_prop, change or remove | false | true | false | false |
| `morphora_design_hair` | design_hair, replace or remove | false | true | false | false |
| `morphora_shape_face` | shape_face, change or reset | false | true | false | false |
| `morphora_tissue_motion` | tissue_motion, gated region updates | false | true | false | false |
| `morphora_pose` | pose, edit or animate | false | true | false | false |
| `morphora_design_outfit` | design_outfit, replace or remove pieces | false | true | false | false |
| `morphora_play_motion` | play_motion, local generation, NPZ upload or playback | false | true | false | false |
| `morphora_export_character` | export_character, JSON or GLB with explicit overwrite | false | true | false | false |
| `morphora_sheet_plan` | sheet_plan, optional persistent brief update | false | true | false | false |
| `morphora_sheet_submit` | upload → sheet_submit, record attempt | false | true | false | false |
| `morphora_generate_sheet` | sheet_task → Antigravity + sheet_job polling → upload → sheet_submit | false | true | true | false |
| `morphora_sheet_status` | sheet_plan with brief=true | true | false | false | true |

The separate `morphora_live_brief` calls `readLiveBrief` in live-brief.mjs. Its hints in the same order are false, false, false, true. The first successful read creates an exclusive empty receipt. Repeating it for the same active job leaves that receipt intact.

## Changed files

- Root README.md, package README.md, package.json and this report cover installation, capabilities, publisher, verification and privacy. The package remains private and uses no new dependencies.
- In packages/morphora-mcp/lib, mcp-server.mjs, mcp-server.d.mts, boundaries.mjs, sheet-tools.mjs, sheet-tools.d.mts, tissue-tool.mjs and protocol.mjs define registration, schemas, input validation and routing.
- bridge.mjs and bridge-client.mjs handle session discovery, authentication, rate limits and failures. subprocess.mjs, antigravity.mjs, live-brief.mjs, live-export.mjs, live-job.mjs and read-live-file.mjs handle CLI and file boundaries.
- packages/morphora-mcp/test/server.test.mjs, tests/unit/agent-commands.test.ts, tests/unit/mcp-server.test.ts and .github/workflows/ci.yml add CI coverage and exercise the actual creator store.
- apps/creator/public/mcp-privacy.html is the policy source for Pages.

## Local verification

- Node 24.20.0, pnpm 12.29.0, macOS. The frozen workspace install passed. No npm publication or third-party MCP SDK is required. Older supported Node versions were not exercised.
- The 35 package tests include all 24 registrations and negative validation cases. Handler tests inject a bridge to verify dispatch, including a denied generation request. The workspace tests additionally exercise the actual store, undo, approvals, simulated CLI retry and cancellation. No provider quota was spent.
- A fresh copy containing only bin, lib and package.json started with an empty environment. Stdio initialize negotiated 2025-11-25, tools/list returned 24, capabilities worked and studio status correctly reported unavailability. A second launch from another directory negotiated 2025-06-18 and authenticated to the real loopback bridge, which reported no open tab. Both exited with code zero on EOF. No remote HTTP MCP or live signed-in CLI was tested.
- Rust formatting, native and Wasm clippy, locked crate tests, licence checks, source verification, engine rebuild and 67 parity and tissue tests passed. The preset catalog matched.
- Both production apps built after retrying a disk-full error. The production exclusion check passed for 59 bundles. The Pages subpath build passed. Both creator builds included the exact policy source.
- Typechecking passed. The full pnpm check run reported 1,185 passing, 28 skipped and 11 timed-out tests across eight files. All 203 tests in those eight files passed when rerun with one worker and unchanged timeouts. AniGuard also passed all 34 tests on rerun after one timeout. The parallel run itself remained red.
- The first Linux CI run rejected the active Node runtime in its tool cache. The Linux launcher now uses /proc/self/exe for that same runtime when available. External CLIs retain file controls. All 31 package tests and 44 focused workspace tests passed locally after the adjustment. [Linux CI](https://github.com/Arxana04/Morphora/actions/runs/53048043809) then passed package launch, 1,196 unit tests with 28 skips, production builds and bundle checks.
- The review follow-up bounds CLI settlement after escalation, preserves split UTF-8, cancels pending bridge and upload work, handles replaced session snapshots and clears stale studio preference. The expanded 35 package tests and 44 focused workspace tests passed locally. See the PR checks for the latest candidate.
- Desktop, Playwright and StyleGuard suites are deferred to GitHub CI under the owner's disk-space waiver. Desktop formatting ran before the local clippy build was interrupted. GitHub-only checks and reviewer approval must be checked on the PR.

## Submission status

The approved [privacy policy](https://arxana04.github.io/Morphora/mcp-privacy.html) returned HTTP 404 before merge. Verify public HTTP 200 and the deployed text after Pages publishes. No directory submission has been made.

This is a local stdio integration. The development HTTP bridge is a private token-authenticated relay with an SSE tab channel. A remote directory checker cannot use it as an MCP URL. Before submitting, verify the target's supported distribution route, supply an approved connection and authentication design for remote use if required, and rerun the actual auditor. See [OpenAI connection testing](https://developers.openai.com/plugins/deploy/connect-chatgpt) and [Claude local desktop extensions](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop). A signed desktop extension and a remote service are outside the verified deliverables.
