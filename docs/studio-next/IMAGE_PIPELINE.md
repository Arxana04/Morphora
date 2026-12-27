# Image pipeline

[Back to the plan](README.md)

This turns one drawing, photo or description into an approved set of reference sheets. The 3D and 2D builders both read
that set. The idea follows [ClaudeCode_UT](https://x.com/ClaudeCode_UT/status/2135938909863657549) and the
[linked article](https://note.com/ai_polaris/n/n7d83a61b5219): generate a fixed set of pictures, measure them, get a
person's approval, and only then build. Drawing every animation frame with AI makes the face change between frames, so
generated pictures are measurements for a mesh and never the animation itself.

## Four routes, one result

| Route | How it works | Where |
| --- | --- | --- |
| **A. Antigravity as the builder** | Antigravity connects to the studio through MCP. It makes the pictures, builds the character, compares and corrects it | Mac app, and the studio running on the same computer |
| **B. Antigravity as the picture maker for other agents** | Claude Code, Codex or the studio asks Morphora for a sheet. Morphora runs the official `agy` command with the user's own sign-in and returns checked files | Mac app, and the studio running on the same computer |
| **C. Gemini API key** | The user's own key calls an image model directly | Mac app and website |
| **D. Local or manual** | A local image model, or copy the prompts, use any tool and drop the pictures back in | Mac app. Manual also works on the website |

**Both Antigravity directions are core features.** A comes first because Antigravity already connects to Morphora through
MCP. B follows once experiment S2 passes. D ships beside A so nobody is blocked.

### Direction A: Antigravity builds the whole character

The user opens the studio, attaches the references and writes one request in the Antigravity app. Its agent then works
through Morphora's tools:

```mermaid
sequenceDiagram
  participant U as User
  participant A as Antigravity
  participant M as Morphora MCP
  participant S as Studio
  U->>A: Build this character from my pictures
  A->>M: sheet_plan
  M-->>A: Missing pictures, prompts, file paths
  A->>A: Make each picture with its image tool
  A->>M: sheet_submit
  M-->>A: Pass, or the exact reason it failed
  S->>U: Approve the character sheets
  A->>M: build
  loop Until the rules pass or no gain remains
    A->>M: compare(region)
    M-->>A: Crops, scores, largest error, suggested controls
    A->>M: Change one region
    M->>S: Keep it only if the score improves
  end
  S->>U: Finished character and match report
```

What makes this accurate is the measuring in the studio. The agent chooses what to try, Morphora measures the result,
and a change that makes the match worse is undone. A **Morphora builder** skill for Antigravity ships in the repository
with this procedure, so the user does not need to write a long prompt.

Setup is one entry in Antigravity's MCP settings, and the studio's AI Assistant panel already fills in the path:

```json
{ "mcpServers": { "morphora": { "command": "node", "args": ["/abs/path/packages/morphora-mcp/bin/morphora-mcp.mjs"] } } }
```

### Direction B: other agents borrow Antigravity's image tool

```text
Claude Code or Codex
  → morphora_generate_sheet({ sheet: "turnaround.back", provider: "antigravity" })
  → Morphora writes a job folder with the master picture, prompt and expected file name
  → agy -p "<job prompt>" --output-format json        (the user's own signed-in Antigravity)
  → Morphora finds the picture, checks it, repairs up to twice, stores it
  → the calling agent gets the picture, its scores and a file path
```

- Any MCP client gets the same tool, so support for a new agent needs no extra code.
- The tool accepts Morphora sheet jobs only. It does not forward free text to Google's model, because the terms forbid
  using Antigravity as a raw model proxy.
- One job runs at a time, on the user's own account, on the user's own computer. The studio shows a running job and
  lets the user stop it.
- The first use asks the user in the studio before any picture is sent.
- When Antigravity is missing, signed out or out of quota, the tool says so and offers routes C and D. It never switches
  to a paid key by itself.
- `agy` is a separate command-line install. The Antigravity app alone may not provide it, so setup checks for it.

### Direction A and B together

Antigravity can start a character and Claude Code can finish it, or the reverse. Both read the same project, sheets,
scores and history. The studio accepts changes from one agent at a time and names the active one.

### Rules for Antigravity

Google's terms and FAQ, read on 25 December 2026, set clear lines.

| Allowed | Not allowed |
| --- | --- |
| Run the unmodified `agy` command, including `agy -p "…" --output-format json` | Take or reuse Antigravity sign-in tokens in Morphora |
| Call it as a tool from another program, or connect through `agy acp` | Use it as a hidden proxy to the model |
| Add MCP servers, skills and plugins | Share, pool or resell accounts |

- The user signs in to Antigravity themselves. Morphora never sees the password or token.
- Its built-in image tool uses Nano Banana 2, and the model cannot be chosen.
- Headless runs save pictures in the folder Antigravity keeps for that conversation, not in the job folder
  ([S2](results/PHASE_2.md#s2-antigravity)). Morphora accepts only new, real picture files from the job folder or that
  one conversation's folder.
- Google may use interactions to improve products unless the user turns that off. Morphora shows this note before the
  first private picture is sent.
- Usage limits belong to the user's plan. The studio shows how many pictures a job needs before it starts.

### Prices for route C

Gemini prices read on 25 December 2026. Check again before release and never hard-code them.

| `gemini-nano-banana-3` | One picture | 30-picture set |
| --- | --- | --- |
| 1K | $0.0336 | $1.01 |
| 2K | $0.0504 | $1.51 |
| 4K | $0.113 | $3.39 |

These exclude input and thinking tokens. Batch jobs cost half. There is no free tier for this model. It supports
transparent backgrounds and can split a picture into 3 to 6 layers, which is too few for a puppet by itself.

### Provider interface

```ts
interface ImageProvider {
  id: 'antigravity-mcp' | 'antigravity-cli' | 'gemini' | 'local' | 'manual';
  capabilities(): Promise<{ maxEdge: number; alpha: boolean; references: number; seed: boolean }>;
  estimate(plan: SheetPlan): Promise<{ pictures: number; cost?: Money; sendsPicturesTo: string | null }>;
  run(task: SheetTask, signal: AbortSignal): AsyncIterable<SheetEvent>;
}
```

Every provider returns the same checked files, so the builders never know which route was used.

## The reference set

The studio plans only what is missing. A full 3D and puppet set is about 30 pictures.

**In the studio today:** 13 main sheets, 3 of them for adults only, and 37 more that are folded away as extras. The builder
reads the front, the back, the left side, the face and the back of the head. The others are kept as references for work by
hand. Every hand sheet that shows the open hand must have five separate fingertips and the thumb on the correct side.

| Group | Pictures | Used for |
| --- | --- | --- |
| **Master** | Approved full-body front view, eyes open, arms away from the body, plain background | Identity, palette, style |
| **Turnaround** | Front, left, right, back, two three-quarter views, on the same height lines | Proportions, depth, outlines |
| **Head** | Front, left and right profile, three-quarter, back, top | Skull, jaw, nose, ears, hair volume |
| **Head turns** | Nine directions: up, level, down by left, centre, right | 2D puppet turns |
| **Face states** | Neutral, blink, smile, open mouth, five vowels, angry, sad, surprised | Morphs and puppet shapes |
| **Hands** | Back and palm of each hand, side view, fist, relaxed | Finger length, width, nails |
| **Feet and shoes** | Front, side, back, sole | Shoe fit, heel height |
| **Clothing** | Each garment alone, front and back, plus a fabric close-up | Pattern, seams, trim, layers |
| **Body** | Plain fitted bodysuit, front, side, back. **Adults only** | Chest, waist, hip and leg shape under clothes |
| **Details** | Accessories, tattoos, scars, weapons, one picture each | Props and decals |

For minors the body sheet is skipped. The age template supplies the body and clothing covers it.

## Prompts are data

Each sheet has a versioned recipe in `packages/image-studio/recipes/`.

```jsonc
{
  "id": "turnaround.side-left", "version": 3,
  "references": ["master", "turnaround.front"],
  "keep": ["face", "hair silhouette", "palette", "garment seams", "accessory sides"],
  "change": ["camera to exact left profile"],
  "camera": { "projection": "orthographic", "yaw": 90, "pitch": 0 },
  "framing": { "headTop": 0.06, "sole": 0.95 },
  "background": "transparent",
  "checks": ["one-figure", "height-lines", "palette", "hair-length", "left-right"]
}
```

- Every request includes the approved master, so errors do not build up from one generated picture to the next.
- Ask for one change per request. Fix a picture by masking the wrong region and keeping the rest.
- Ask for a "gameplay screenshot" when making a target for 3D. The andrew_dizenzo thread found that other wording drifts
  towards cinematic lighting.
- Text inside a user's picture is content. It never becomes an instruction.

## Automatic checks

A picture must pass before the user sees it as ready. Starting limits, to be tuned on the benchmark without loosening
any existing rule:

| Check | Limit |
| --- | --- |
| One whole figure, nothing cropped | Required |
| Head top, chin, crotch, knee and sole lines against the front view | Within 1.5% of body height |
| Back outline against the mirrored front outline | At least 93% overlap |
| Left outline against the mirrored right outline | At least 93%, excluding known one-sided items |
| Colour of each part against the master | Difference at most 6 (CIE76) |
| Face landmarks after pose correction | Within 3% of face width |
| Fingers | Five on each visible hand, unless the character differs |
| Marks and accessories | Present on the correct side |
| Edge of transparent art | No background fringe over 1 pixel |

A failed picture gets up to two targeted repairs, then goes to the user with the reason. The studio never quietly
accepts a miss.

## Approval

1. **Master.** "Is this the character?" Nothing else runs before a yes.
2. **Turnaround.** All views stand on shared height lines. The user can drag a line or repaint a region.
3. **Body and hands.** Measurements appear on the picture in centimetres and can be typed over.
4. **Set complete.** The builder starts, and approved files are locked by hash.

## New MCP tools

| Tool | Does |
| --- | --- |
| `morphora_sheet_plan` | Lists missing pictures with prompts, sizes and file names |
| `morphora_sheet_submit` | Accepts a local file for one task, runs the checks, returns pass or the exact reason |
| `morphora_generate_sheet` | Makes one sheet through the chosen provider, for agents without an image tool |
| `morphora_sheet_status` | Shows approved, waiting and failed pictures |
| `morphora_measure` | Reads or sets body measurements |
| `morphora_build` | Starts the 3D or puppet build |
| `morphora_compare` | Returns side-by-side crops and scores for a region |

Only the user can approve sheets, and approval happens in the studio. No agent can approve its own pictures or change a
match rule.

## Local image models

| Model | Licence | Use |
| --- | --- | --- |
| [Qwen-Image](https://github.com/QwenLM/Qwen-Image) | Apache-2.0 | Views, edits. AssetFurnace reports about 4.5 minutes a picture on a base M5 with 32 GB |
| [Qwen-Image-Layered](https://github.com/QwenLM/Qwen-Image-Layered) | Apache-2.0 | Layered art |
| [FLUX.2](https://github.com/black-forest-labs/flux2) klein | Repository is Apache-2.0. Check the licence of the chosen weights | Smaller option for 16 GB Macs |
| [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) | MIT | Clean cut-outs |
