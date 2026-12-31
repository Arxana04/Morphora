<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/creator/public/favicon.svg">
  <img src="docs/brand/mark-on-light.svg" width="128" alt="Morphora logo">
</picture>

<h1>Morphora</h1>

<p><b>Shape anime characters in real-time 3D, by hand or with your AI assistant, then ship them to your game as clean glTF.</b></p>

<p>
<a href="https://arxana04.github.io/Morphora/"><img src="https://img.shields.io/website?url=https%3A%2F%2Farxana04.github.io%2FMorphora%2F&style=for-the-badge&label=website&up_message=live&up_color=E040FB&down_color=lightgrey" alt="Website status"></a>
<a href="https://github.com/Arxana04/Morphora/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Arxana04/Morphora/ci.yml?branch=main&style=for-the-badge&label=CI&color=7C5CFF" alt="CI status"></a>
<a href="https://github.com/Arxana04/Morphora/actions/workflows/codeql.yml"><img src="https://img.shields.io/github/actions/workflow/status/Arxana04/Morphora/codeql.yml?branch=main&style=for-the-badge&label=CodeQL&color=7C5CFF" alt="CodeQL status"></a>
<br>
<a href="https://woc.codesocial.tech"><img src="https://img.shields.io/badge/Winter_of_Code_Social-2026-8C9CFF?style=for-the-badge" alt="Winter of Code Social 2026"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-7C5CFF?style=for-the-badge" alt="MIT licence"></a>
<img src="https://img.shields.io/badge/three.js-r188-E040FB?style=for-the-badge" alt="three.js r188">
<img src="https://img.shields.io/badge/TypeScript-strict-7C5CFF?style=for-the-badge" alt="TypeScript strict">
<img src="https://img.shields.io/badge/MCP-ready-E040FB?style=for-the-badge" alt="MCP ready">
<a href="https://m8ven.ai/mcp/arxana04/morphora?s=readme"><img src="https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fm8ven.ai%2Fbadge%2Fmcp%2Farxana04%2Fmorphora&amp;query=substring-before%28substring-after%28%2F%2A%2F%40aria-label%2C+%27%3A+%27%29%2C+%27+%C2%B7+%27%29&amp;label=M8ven+Score&amp;style=for-the-badge&amp;color=7C5CFF" alt="M8ven Score"></a>
<!-- 6126db5 -->
</p>

<p>
<a href="https://arxana04.github.io/Morphora/">Website</a> ·
<a href="https://arxana04.github.io/Morphora/#/studio">Open the studio</a> ·
<a href="#-quick-start">Quick start</a> ·
<a href="#-bring-your-ai">Bring your AI</a> ·
<a href="docs/ARCHITECTURE.md">Architecture</a> ·
<a href="#-contributing">Contributing</a>
</p>

<p>
<a href="https://arxana04.github.io/Morphora/#/studio"><img src="https://img.shields.io/badge/%E2%96%B6%20Try%20it%20live-arxana04.github.io%2FMorphora-7C5CFF?style=for-the-badge" alt="Try Morphora live in your browser"></a>
</p>

<img src="docs/media/demo.gif" width="100%" alt="Shaping a character in the Morphora studio: presets, proportions, height and outfit change live">

<sub>No install needed: the whole studio runs in your browser at <a href="https://arxana04.github.io/Morphora/">arxana04.github.io/Morphora</a>.</sub>

</div>

## Why Morphora

- 🎚️ **Shape, don't sculpt.** Ten body presets, seven morph sliders and height in real metres, all on one shared 62-bone `humanoid_v1` rig.
- 💇 **V2 characters that move** *(in review)*. Illustrated anime faces that blink, twin tails that swing with the body, and garments fitted to each body revision by ClothEngine. Anya V2 and Alex V2 are on the website as previews while their StyleGuard review finishes; the approved V1 bodies stay available.
- 👕 **Dress in seconds.** Layered clothing fitted to the skeleton and swapped live, with studio lighting and camera presets.
- 🤖 **Your AI, inside the studio.** A built-in MCP server lets Claude Code, Codex, Antigravity or any MCP client edit the character, look at screenshots and iterate with you.
- 🧍 **Pictures → character.** Drop in any number of pictures of one character, in any order. Morphora works out what each one shows and builds an editable, rigged character from them.
- 🖼️ **Image → 3D props.** Pin a reference photo, bring a GLB from img2threejs, TRELLIS, Tripo or Blender, and attach it to a hand, the back or the hips.
- 🦴 **AnatomyGuard.** Pose every joint, finger, lid, brow, lip and the jaw inside human limits, drag a hand and the arm follows, set keys on a timeline, and run a check that measures all 72 parts on the real mesh. [How it works](docs/ANATOMYGUARD.md).
- 📚 **Model libraries.** Browse editable anime models and the **Custom models** made with Morphora, and drop your own creatures, mecha and robots into the Non-human library (see [`src/nonHuman`](apps/creator/src/nonHuman/README.md)).
- 📦 **Ship as data.** Export a validated GLB with its skeleton, or a schema-checked JSON config that the runtime package respawns in your game.
- 🔒 **Local and safe.** Everything runs in your browser. Models are checked before they load, and the AI bridge is token-protected and never leaves your machine.

## 🧪 One character, different coding agents

Tessa Quill is an original character. Each agent got the same three pictures and worked only through Morphora's MCP tools.

<img src="docs/media/agent-reference.jpg" width="100%" alt="Reference pictures of Tessa Quill: face, front and back. Teal bob, rust-red jacket, cream skirt, dark tights, brown boots">
<p align="center"><sub><b>Reference</b>: the three pictures both agents worked from</sub></p>

**Claude Code**

<img src="docs/media/agent-claude-code.jpg" width="100%" alt="Claude Code's Tessa Quill in Morphora: face, front, back and running">
<p align="center"><sub>Matched from the pictures, then refined: hand-placed fringe strands, mole, stud earrings, skirt length and stance</sub></p>

**Antigravity**

<img src="docs/media/agent-antigravity.jpg" width="100%" alt="Antigravity's Tessa Quill in Morphora, holding a clock-hand staff">
<p align="center"><sub>Antigravity drew the reference pictures, built the character and modelled the clock-hand staff</sub></p>

| Agent | Status |
| :-- | :-- |
| Claude Code | ✅ Shown above |
| Antigravity | ✅ Shown above. Rebuilt from the settings it reported; we added the stance that holds the staff upright |
| OpenCode | 🔜 Coming later |
| Codex | 🔜 Coming later |

What still differs from the drawings: hair falls in thicker strands, boots are always laced, and skirt pleats are softer. Both versions are in the studio under **Anime models → Custom models**, ready to edit.

## 📸 Gallery

<table>
<tr>
<td width="50%"><img src="docs/media/landing-hero.jpg" alt="Morphora landing page: the white Morphora mark and serif headline over the anime hero reel"><p align="center"><sub><b>Landing page</b>: illustrated hero reel with a liquid WebGL reveal</sub></p></td>
<td width="50%"><img src="docs/media/community-gallery.jpg" alt="Morphora community gallery: eight AI-generated character portraits arranged in a four-column grid"><p align="center"><sub><b>Community gallery</b>: eight AI portraits with a keyboard-friendly viewer</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/studio-home.jpg" alt="Light-mode studio home with the character creator, anime models, saved projects and animations"><p align="center"><sub><b>Studio home</b>: light mode and project shortcuts</sub></p></td>
<td width="50%"><img src="docs/media/studio.png" alt="Light-mode studio with Tessa Quill, her reference picture, body presets and morph sliders"><p align="center"><sub><b>Studio</b>: presets, morphs and live render stats</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/ai-assistant.gif" alt="An MCP client renames, reshapes and dresses the character, then attaches a crystal prop to her hand"><p align="center"><sub><b>AI assistant</b>: an MCP client edits the character and attaches a prop</sub></p></td>
<td width="50%"><img src="docs/media/image-to-3d.png" alt="Image to 3D: a concept image of a crystal shard next to the character holding it"><p align="center"><sub><b>Image → 3D</b>: concept → GLB → in the character's hand</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/pose-and-rig.jpg" alt="Pose and rig: the elbow selected on Tessa Quill, with joint limits, pose library and key timeline"><p align="center"><sub><b>Pose & rig</b>: AnatomyGuard joints, pose library and keys</sub></p></td>
<td width="50%"><img src="docs/media/custom-models.jpg" alt="Custom models: Maren Voss running in the model library"><p align="center"><sub><b>Custom models</b>: characters made in Morphora, animated and editable</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/v2-character.jpg" alt="A V2 female character from a three-quarter view with purple twin tails"><p align="center"><sub><b>V2 characters</b> (preview, in review): illustrated faces, twin tails, fitted clothes</sub></p></td>
<td width="50%"><img src="docs/media/anatomy-view.jpg" alt="The studio with the developer Anatomy View open: visualisation modes and camera presets beside the character"><p align="center"><sub><b>Anatomy View</b> (dev): skeleton, weights, normals, measurements</sub></p></td>
</tr>
</table>

<details>
<summary><b>🎬 Site tour</b>: scroll from the hero reel to the community gallery</summary>
<br>
<img src="docs/media/site-tour-gallery.gif" width="100%" alt="Scrolling through the Morphora landing page from the illustrated hero reel and product sections to the community gallery">
</details>

All media is captured from the real app with `node scripts/capture-readme-media.mjs`, `node scripts/capture-v2-assets.mjs` and `node scripts/capture-studio-home.mjs` while `pnpm dev:creator` runs.

## 🚀 Quick start

You need **Node.js 24** and **pnpm 12**.

```bash
git clone https://github.com/Arxana04/Morphora.git
cd Morphora
pnpm install
pnpm dev:creator
```

Open <http://localhost:5173>. The landing page is at `#/` and the studio at `#/studio`.

> [!TIP]
> Just want to try it? The latest `main` is deployed to **[arxana04.github.io/Morphora](https://arxana04.github.io/Morphora/)** by GitHub Pages on every push, with nothing to install. It serves the StyleGuard-approved V1 models plus the V2 characters as labelled, hash-pinned previews (`styleguard/standards/preview-inventory.json`).

<details>
<summary><b>Other commands</b></summary>

| Command | What it does |
| :-- | :-- |
| `pnpm dev:playground` | Runtime playground on <http://localhost:5174> that spawns exported characters |
| `pnpm build` | Production builds of every package and both apps |
| `MORPHORA_BASE=/Morphora/ pnpm --filter @character-studio/creator build` | Build the site for a sub-path such as GitHub Pages |
| `pnpm check` | Typecheck everything and run the unit tests |
| `pnpm motion:setup` | Install [text to motion](docs/GENERATORS.md) on this computer (about 6 GB) |
| `pnpm test:e2e` | Playwright end-to-end tests against the built apps (`pnpm build` first) |

</details>

## 🤖 Bring your AI

Morphora ships an MCP server, [`packages/morphora-mcp`](packages/morphora-mcp), that controls the studio tab you have open. See the [MCP privacy policy](https://arxana04.github.io/Morphora/mcp-privacy.html) and [local setup](packages/morphora-mcp/README.md).

```bash
# Claude Code, from anywhere (inside this repo, .mcp.json already registers it)
claude mcp add --scope user morphora -- node /path/to/Morphora/packages/morphora-mcp/bin/morphora-mcp.mjs
```

Codex, Antigravity, OpenCode and other MCP clients use the same command; **From pictures → AI assistant** in the studio shows the exact setup for each one. Then just ask:

> *"Make my character an athletic 1.82 m swordsman with tanned skin, then show me a 3/4 view."*

| Tool | What it does |
| :-- | :-- |
| `morphora_capabilities` | Offline protocol versions, file limits and tool names |
| `morphora_status`, `morphora_get_character`, `morphora_list_assets` | Read the studio state and what can be equipped |
| `morphora_update_character` | Change body, morphs, height, skin, name and clothing as one undo step |
| `morphora_screenshot` | Capture the viewport from any camera view so the AI can check its work |
| `morphora_set_reference_image`, `morphora_get_reference_image` | Share a reference photo between you and the AI |
| `morphora_character_from_image` | Match the character to any number of pictures (skin, hair, eyes, face, clothing) in one undo step |
| `morphora_import_model`, `morphora_update_prop` | Attach a self-contained GLB and position it |
| `morphora_design_hair` | Grow and edit hair that fits the head, including hand-placed locks |
| `morphora_shape_face` | Shape jaw, chin, cheeks, eyes, brows, nose and mouth (-1 to 1), colors, marks, closed eyes and earrings |
| `morphora_design_outfit` | Tailor a top, bottom and shoes to the body, piece by piece |
| `morphora_tissue_motion` | Configure soft-tissue motion for user-confirmed adult characters (refused otherwise) |
| `morphora_sheet_plan`, `morphora_sheet_status` | List planned character reference sheets, prompts, blockers and measurements |
| `morphora_sheet_submit` | Hand in a drawn character sheet for measurement before user approval in the studio |
| `morphora_generate_sheet` | Draw a planned sheet with the user's own signed-in Antigravity command once allowed in the studio |
| `morphora_pose` | Pose joints, fingers and face, animate with keys, or check that every movement works |
| `morphora_play_motion` | Play a clip, load a Kimodo `.npz`, or generate motion from a sentence |
| `morphora_history`, `morphora_save`, `morphora_export_character` | Undo/redo, save to the browser library, export GLB or JSON |

```mermaid
flowchart LR
  A[AI client<br/>Claude Code · Codex · Antigravity] -- stdio MCP --> B[morphora-mcp]
  B -- HTTP + session token --> C[Vite dev server bridge]
  C -- server-sent events --> D[Studio tab in your browser]
  D -- result + screenshot --> C
```

## 🎮 Use characters in your game

**In any three.js project:** press **Export GLB**, put the file in your project, then press **Copy code**. You get plain three.js code with your file name filled in and no Morphora dependency:

```ts
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const { scene: character, animations } = await new GLTFLoader().loadAsync('/tessa_quill.glb');
scene.add(character); // rigged and skinned; animations holds Idle, Walk, Run, Sprint, Jump and your own pose or keys
```

Unity, Unreal, Godot and Blender have glTF importers too, though we only test three.js. The file carries the skeleton, clothes, hair and clips with standard materials. Anime shading, outlines, blinking and painted expressions belong to Morphora's own runtime.

**Inside this repository,** the runtime package draws characters exactly as the studio does. It is not on npm and needs the `assets` folder:

```ts
import { spawnCharacter } from '@character-studio/character-runtime';

const hero = await spawnCharacter({ config, position: [0, 0, 0] }); // config: the JSON project file
scene.add(hero.object3D);
```

Use it for characters you own. The series characters in the library belong to their creators and are not licensed for your game.

## 🧱 How it's built

A typed pnpm monorepo on Three.js, React 19 and Vite.

| Package | Responsibility |
| :-- | :-- |
| [`shared-types`](packages/shared-types) | Zod schemas, security limits, migrations |
| [`character-document`](packages/character-document) | Version 2 character document schema, measurements, origin tracking and adult-only rules |
| [`rigging`](packages/rigging) | `humanoid_v1` skeleton, bone aliases, sockets |
| [`asset-registry`](packages/asset-registry) | Data-driven catalogue and compatibility rules |
| [`asset-loader`](packages/asset-loader) | Reference-counted, size-checked GLB loading |
| [`material-system`](packages/material-system) | Skin tones, inspection materials, texture budgets |
| [`character-assembler`](packages/character-assembler) | Builds a rigged character from a config |
| [`character-exporter`](packages/character-exporter) | GLB and JSON export |
| [`character-runtime`](packages/character-runtime) | One-call spawning for games |
| [`engine`](packages/engine) | Standalone `@morphora/engine` ESM runtime for exported GLBs in Three.js games |
| [`cloth-engine`](packages/cloth-engine) | Indexed humanoid skin analysis in metres for garment fitting |
| [`mo-engine`](packages/mo-engine) | Soft-tissue solver and outline renderer behind one TypeScript / WebAssembly interface |
| [`puppet`](packages/puppet) | 2D layered mesh puppet format, rigging, motion player and checks |
| [`hair-design`](packages/hair-design) | Grows editable anime hair on any `humanoid_v1` head |
| [`outfit-design`](packages/outfit-design) | Tailors editable clothing to the body it is worn on |
| [`motion-retarget`](packages/motion-retarget) | Reads Kimodo motion and fits it to a character |
| [`generators`](packages/generators) | Optional local AI: text to motion, video to animated model |
| [`morphora-mcp`](packages/morphora-mcp) | MCP server and local studio bridge |

Read more in [Architecture](docs/ARCHITECTURE.md), [Character schema](docs/CHARACTER_SCHEMA.md), [Skeleton spec](docs/SKELETON_SPEC.md) and [Asset compatibility](docs/ASSET_COMPATIBILITY.md).

## 🧪 Quality

Every pull request is checked automatically so you get fast feedback before a maintainer reviews it:

| Check | What it does |
| --- | --- |
| **CI** | Typecheck, unit tests (Vitest), production builds, GitHub Pages sub-path build, Playwright E2E, AniGuard, presets and StyleGuard tests ([workflow](.github/workflows/ci.yml)) |
| **CodeQL** | Security and quality analysis for TypeScript and JavaScript ([workflow](.github/workflows/codeql.yml)) |
| **Dependency review** | Blocks new packages with high-severity vulnerabilities or incompatible licences ([workflow](.github/workflows/dependency-review.yml)) |
| **StyleGuard** | Asset submission validation and signed library protection ([workflow](.github/workflows/styleguard.yml)) |
| **Community** | Conventional PR titles (`fix(studio): …`), size labels and first-time contributor welcome ([workflow](.github/workflows/community.yml)) |
| **Pull request triage** | Automatic `area:` labels and WOCS `wocs` + level label verification ([workflow](.github/workflows/pr-triage.yml)) |

Dependabot keeps npm and GitHub Actions dependencies up to date.

## 📂 Find the right files

> [!TIP]
> Developer tools ship only in `pnpm dev:creator`: press <kbd>Shift</kbd>+<kbd>A</kbd> for the Anatomy View and <kbd>Shift</kbd>+<kbd>S</kbd> for Mesh Sculpt. `node scripts/check-production.mjs` confirms they stay out of production bundles.

| Area | Start here |
| --- | --- |
| Creator UI and preview setup | [apps/creator](apps/creator) |
| Runtime playground | [apps/playground](apps/playground) |
| Character assembly, rigging, loading, materials and export | [packages](packages) |
| Asset IDs, versions and runtime paths | [assets/registry.json](assets/registry.json) |
| Asset builders and packaging | [scripts](scripts) |
| Animation checks and local video motion | [AniGuard](docs/ANIGUARD.md) |
| Hair design, text to motion and video to 3D | [Generators](docs/GENERATORS.md) |
| Plan for the next studio: Rust core, Mac app, images to 3D, physics and 2D puppets | [Studio Next](docs/studio-next/README.md) |
| Fitting, validation and signed publication | [styleguard](styleguard) |
| Candidate geometry and evidence | [Alex V2](review/alex-v2/README.md) and [Anya V2](review/anya-v2/VALIDATION_REPORT.md) |
| Unit and browser tests | [tests](tests) |

### Character assets

Check the body ID and revision before fitting a garment. Development previews may load candidates from [review](review). Preserve these paths while loaders or tests reference them. Keep the editable cage, exported GLB and fitting proxy distinct. See the [architecture](docs/ARCHITECTURE.md) and [fitting guide](styleguard/docs/FITTING.md).

## 🗺️ Roadmap

- [x] Body presets, morphs and real-metre height
- [x] Layered clothing on a shared rig
- [x] GLB and JSON export, runtime package
- [x] AI assistant over MCP
- [x] Image → 3D props and reference overlay
- [x] V2 bodies with hair motion, blinking and fitted garments
- [x] Developer Anatomy View, Mesh Sculpt and ClothEngine body analysis
- [x] Live website on GitHub Pages, with the studio home menu and intro
- [x] Editable generated hair with eight cuts and hand-placed locks
- [x] Text to motion on your own computer, imported motion clips and animated models
- [x] AnatomyGuard: full body, hand and face posing with keys and a movement check
- [ ] More faces and eyes in production
- [ ] Accessories and material editing

## 🤝 Contributing

Morphora is a **[Winter of Code Social 2026](https://woc.codesocial.tech)** project. New contributors are very welcome, including first-timers.

1. Read **[CONTRIBUTING.md](CONTRIBUTING.md)**: setup, how to claim an issue, pull-request steps, WOCS labels and points, and our AI-assistance policy.
2. Pick an [open WOCS issue](https://github.com/Arxana04/Morphora/issues?q=is%3Aissue+is%3Aopen+label%3Awocs); [`level 1`](https://github.com/Arxana04/Morphora/issues?q=is%3Aissue+is%3Aopen+label%3Awocs+label%3A%22level+1%22) issues are the best place to start.
3. Comment to claim it, wait to be assigned, then open a pull request into `main` that closes it.

Also review our [Code of Conduct](CODE_OF_CONDUCT.md) and report security issues privately as described in [SECURITY.md](SECURITY.md).

## Contributors

Thank you to everyone helping build Morphora. Every merged pull request adds your photo here automatically.

<a href="https://github.com/Arxana04/Morphora/graphs/contributors">
  <img src="docs/media/contributors.svg" alt="Photos of everyone who has contributed to Morphora">
</a>

<sub>Want to see yourself here? Pick an <a href="https://github.com/Arxana04/Morphora/issues?q=is%3Aissue+is%3Aopen+label%3Awocs">open WOCS issue</a> and follow the <a href="#-contributing">contributing steps</a>. Your photo appears a few minutes after your pull request is merged.</sub>

## 📄 License

[MIT](LICENSE). Bundled 3D assets declare their own licences in [`assets/registry.json`](assets/registry.json); all current assets are MIT.

<div align="center">
<br>
<sub>If Morphora helps you, a ⭐ helps others find it. · <a href="#morphora">Back to top ↑</a></sub>
</div>
