# Morphora MCP server

Lets AI coding assistants — **Claude Code, Codex, Antigravity**, or any client that speaks the
[Model Context Protocol](https://modelcontextprotocol.io) — drive the Morphora character studio:
read and edit the character, take viewport screenshots to check their work, and import 3D models
(for example ones built from a photo with [img2threejs](https://github.com/img2threejs/img2threejs)).

Published in source form by [Arxana04](https://github.com/Arxana04/Morphora).
[Privacy policy](https://arxana04.github.io/Morphora/mcp-privacy.html) · [Compliance report](COMPLIANCE.md)

## Install and verify

The package is private. Clone the repository. Use Node 24 and pnpm 12.29.0 for the full workspace.
The stdio server itself declares Node 18+ and imports only Node built-ins and sibling modules.
Run from the checkout root.

```sh
pnpm install --frozen-lockfile
pnpm --filter @morphora/mcp test
node packages/morphora-mcp/bin/morphora-mcp.mjs
```

The last command waits for JSON-RPC on stdin. Close stdin to stop. Use an absolute path to Node and
to the entry file when the client starts elsewhere. No environment variables, studio, login or optional
CLI are required for initialize, tools/list or morphora_capabilities. A missing studio causes a tool
error for morphora_status. The server negotiates 2025-11-25, 2025-06-18, 2025-03-26 or 2024-11-05.
Use newline-delimited JSON, with diagnostics on stderr. There is no hosted HTTP MCP endpoint.

## Local trust and optional configuration

Only connect clients authorized to control the active studio tab. Start the server in a dedicated
working folder or set MORPHORA_WORKSPACE to an absolute directory you control. File arguments must
be absolute and under that root. Avoid shared writable directories. Traversal, links below the root
and multiply linked files are rejected. Place source images, motion and model inputs there. Build
GLBs there even when working from a temporary reference copy. The operating system temp area also
holds server-generated private folders. Delete reference copies after use.

The studio rotates its token on startup. Protect the session file, never commit tokens, and keep
the bridge on loopback. An authenticated session stream reports connectivity. The bridge allows
600 authenticated agent requests per 60-second window, shared by its clients. On HTTP 429 wait
for the window to reset. Check state before repeating any write. Browser actions can be logged in
the studio. See the policy for drafts, downloads, storage and deletion.

Optional integrations are independent of startup.

- Photo analysis can fetch MediaPipe weights from Google. Run `pnpm motion:setup` separately for
  local text-to-motion. Setup downloads model files.
- For sheet generation install and sign in to agy, make it available on an absolute PATH entry
  and allow it in the studio. Prompts and approved pictures can leave the machine. One drawing runs
  at a time per process, with a four-minute deadline. The separate morphora-live.mjs entry reads
  one short-lived drawing brief by job ID and records receipt. It has no studio tools.
- Optional 2D Live export uses the workspace build of packages/puppet/dist/archive.js and the
  scripts/puppetloom-build.mjs helper. Build with `pnpm build:packages`. MORPHORA_PUPPETLOOM_CLI
  selects a trusted absolute path to the built JavaScript CLI (.js, .mjs or .cjs), defaulting to
  ~/.local/share/morphora/PuppetLoom/apps/cli/dist/index.js. Do not pass a shell command or flags.
  On POSIX the resolved program must be owned by the current user or root and must not be group-
  or world-writable. Protect its parent folders too. Export times out after five minutes.
  Child processes receive selected home, locale, temporary directory and system path settings.
  The environment filter does not sandbox installed programs or their account access.

## How it fits together

```
assistant ──stdio/MCP──▶ morphora-mcp ──HTTP + token──▶ Vite dev/preview server ──SSE──▶ studio tab
```

1. `pnpm dev:creator` starts the studio and writes `<repo>/.morphora/agent.json` (URL + a random
   per-session token, mode 0600, git-ignored).
2. Open http://localhost:5173 — the tab connects to the bridge (sidebar → **AI Assistant** shows a green dot).
3. Your assistant launches `morphora-mcp`, which reads that file and relays tool calls to the tab.

Agent requests need the token; the endpoints the tab uses accept only same-origin browser requests.
A static production build has no bridge.

## Connect an assistant

| Assistant | Setup |
| --- | --- |
| Claude Code | Inside this repo: approve the `morphora` server from `.mcp.json`. Anywhere: `claude mcp add --scope user morphora -- node /abs/path/packages/morphora-mcp/bin/morphora-mcp.mjs` |
| Codex | `codex mcp add morphora -- node /abs/path/packages/morphora-mcp/bin/morphora-mcp.mjs`, or `[mcp_servers.morphora]` with `command = "node"`, `args = ["/abs/path/…/morphora-mcp.mjs"]` in `~/.codex/config.toml` |
| Antigravity | Agent panel menu → MCP Servers → Manage MCP Servers → View raw config, add `{"mcpServers":{"morphora":{"command":"node","args":["/abs/path/…/morphora-mcp.mjs"]}}}` |

The studio's **AI Assistant** panel shows these snippets with your real path filled in.

Set `MORPHORA_BRIDGE_FILE` for a different session file. A paired `MORPHORA_URL` and `MORPHORA_TOKEN` override discovery. Use only localhost, 127.0.0.1 or [::1]. Redirects are disabled.

## Tools

| Tool | What it does |
| --- | --- |
| `morphora_capabilities` | Offline protocol versions, file limits and tool names |
| `morphora_status` | Is the studio running and a tab connected? |
| `morphora_get_character` | Current config, supported morphs, props, unsaved state |
| `morphora_list_assets` | Presets, clothing ids, morph/proportion ranges, views, placements |
| `morphora_update_character` | Name, gender, preset, height, skin tone, look (anime or realistic), morphs, proportions, clothing — one undo step |
| `morphora_history` | Undo / redo |
| `morphora_save` | Save to the user's local library |
| `morphora_screenshot` | PNG of the viewport, optionally from a preset view |
| `morphora_set_reference_image` / `morphora_get_reference_image` | Push a photo into the studio, or fetch the user's (also saved to a temp file for img2threejs) |
| `morphora_character_from_image` | Match the character to any number of pictures in any order (skin, hair, eyes, face, clothing) in one undo step; compares the result with the picture, refines it and reports the difference before and after. Photo analysis may fetch models. Assistants can retrieve reference pictures. Checks the result against the [match rules](../../docs/PHOTO_RULES.md); `rounds` repeats while it gets closer |
| `morphora_import_model` / `morphora_update_prop` | Load a self-contained `.glb` onto a socket (hand, back, head, hips) or beside the character; move, turn, resize, remove. Long objects in a hand are held in a closed fist, and `grip` says where along their length |
| `morphora_design_hair` | Grow and edit hair that fits the head, including hand-placed locks |
| `morphora_shape_face` | Shape jaw, chin, cheeks, eyes, brows, nose and mouth (-1..1, 0 is the authored face), set iris and brow colors, add under-eye lines, scars, moles or nostrils, keep an eye shut, and add earrings |
| `morphora_design_outfit` | Tailor a top, bottom and shoes to the body, piece by piece, including open coats, sashes, tights and tall boots |
| `morphora_tissue_motion` | Soft-tissue motion for characters the user has confirmed as adults. Refused otherwise. Availability depends on studio settings |
| `morphora_sheet_plan` / `morphora_sheet_status` | The reference pictures one character needs, with prompts, what blocks each one, and every measurement |
| `morphora_sheet_submit` | Hand in a drawn picture. It is measured, and passes or comes back with the reason. Only the user approves, in the studio |
| `morphora_generate_sheet` | Draws one planned sheet with the user's own signed-in `agy` command. The user must allow it in the studio first, and can stop it there at any time |
| `morphora_pose` | Pose every joint, finger and face control, animate with keys, or check that every movement works |
| `morphora_play_motion` | Play a clip, load a Kimodo `.npz`, or generate motion from a sentence |
| `morphora_export_character` | Validated JSON inline, or a rigged `.glb` written to disk |

Imported models are checked like registry assets (≤ 50 MB, ≤ 250k triangles, textures ≤ 4096 px)
and must not reference external files.
