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
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-7C5CFF?style=for-the-badge" alt="MIT licence"></a>
<img src="https://img.shields.io/badge/three.js-r187-E040FB?style=for-the-badge" alt="three.js r187">
<img src="https://img.shields.io/badge/TypeScript-strict-7C5CFF?style=for-the-badge" alt="TypeScript strict">
<img src="https://img.shields.io/badge/MCP-ready-E040FB?style=for-the-badge" alt="MCP ready">
</p>

<p>
<a href="https://arxana04.github.io/Morphora/">Website</a> ·
<a href="https://arxana04.github.io/Morphora/#/studio">Open the studio</a> ·
<a href="#-quick-start">Quick start</a> ·
<a href="#-bring-your-ai">Bring your AI</a> ·
<a href="docs/ARCHITECTURE.md">Architecture</a>
</p>

<p>
<a href="https://arxana04.github.io/Morphora/#/studio"><img src="https://img.shields.io/badge/%E2%96%B6%20Try%20it%20live-arxana04.github.io%2FMorphora-7C5CFF?style=for-the-badge" alt="Try Morphora live in your browser"></a>
</p>

<img src="docs/media/demo.gif" width="100%" alt="Shaping a character in the Morphora studio: presets, proportions, height and outfit change live">

<sub>No install needed: the whole studio runs in your browser at <a href="https://arxana04.github.io/Morphora/">arxana04.github.io/Morphora</a>.</sub>

</div>

## ✨ Why Morphora

- 🎚️ **Shape, don't sculpt.** Ten body presets, seven morph sliders and height in real metres, all on one shared 62-bone `humanoid_v1` rig.
- 💇 **V2 characters that move** *(in review)*. Illustrated anime faces that blink, twin tails that swing with the body, and garments fitted to each body revision by ClothEngine. Anya V2 and Alex V2 are on the website as previews while their StyleGuard review finishes; the approved V1 bodies stay available.
- 👕 **Dress in seconds.** Layered clothing fitted to the skeleton and swapped live, with studio lighting and camera presets.
- 🤖 **Your AI, inside the studio.** A built-in MCP server lets Claude Code, Codex, Antigravity or any MCP client edit the character, look at screenshots and iterate with you.
- 🧍 **Pictures → character.** Drop in any number of pictures of one character, in any order. Morphora works out what each one shows and builds an editable, rigged character from them.
- 🖼️ **Image → 3D props.** Pin a reference photo, bring a GLB from img2threejs, TRELLIS, Tripo or Blender, and attach it to a hand, the back or the hips.
- 📚 **Model libraries.** Browse editable anime models, and drop your own creatures, mecha and robots into the Non-human library (see [`src/nonHuman`](apps/creator/src/nonHuman/README.md)).
- 📦 **Ship as data.** Export a validated GLB with its skeleton, or a schema-checked JSON config that the runtime package respawns in your game.
- 🔒 **Local and safe.** Everything runs in your browser. Models are checked before they load, and the AI bridge is token-protected and never leaves your machine.

## 📸 Gallery

<table>
<tr>
<td width="50%"><img src="docs/media/landing-hero.jpg" alt="Morphora landing page: the white Morphora mark and serif headline over the anime hero reel"><p align="center"><sub><b>Landing page</b>: illustrated hero reel with a liquid WebGL reveal</sub></p></td>
<td width="50%"><img src="docs/media/community-gallery.jpg" alt="Morphora community gallery: eight AI-generated character portraits arranged in a four-column grid"><p align="center"><sub><b>Community gallery</b>: eight AI portraits with a keyboard-friendly viewer</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/studio-home.jpg" alt="Light-mode studio home with the character creator, anime models, saved projects and animations"><p align="center"><sub><b>Studio home</b>: light mode and project shortcuts</sub></p></td>
<td width="50%"><img src="docs/media/studio.png" alt="Light-mode studio with Nyx Vale, body presets, morph sliders and render stats"><p align="center"><sub><b>Studio</b>: presets, morphs and live render stats</sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/ai-assistant.gif" alt="An MCP client renames, reshapes and dresses the character, then attaches a crystal prop to her hand"><p align="center"><sub><b>AI assistant</b>: an MCP client edits the character and attaches a prop</sub></p></td>
<td width="50%"><img src="docs/media/image-to-3d.png" alt="Image to 3D: a concept image of a crystal shard next to the character holding it"><p align="center"><sub><b>Image → 3D</b>: concept → GLB → in the character's hand</sub></p></td>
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

Morphora ships an MCP server, [`packages/morphora-mcp`](packages/morphora-mcp), that controls the studio tab you have open.

```bash
# Claude Code, from anywhere (inside this repo, .mcp.json already registers it)
claude mcp add --scope user morphora -- node /path/to/Morphora/packages/morphora-mcp/bin/morphora-mcp.mjs
```

Codex, Antigravity and other MCP clients use the same command; the studio's **AI Assistant** panel shows the exact setup for each one. Then just ask:

> *"Make my character an athletic 1.82 m swordsman with tanned skin, then show me a 3/4 view."*

| Tool | What it does |
| :-- | :-- |
| `morphora_status`, `morphora_get_character`, `morphora_list_assets` | Read the studio state and what can be equipped |
| `morphora_update_character` | Change body, morphs, height, skin, name and clothing as one undo step |
| `morphora_screenshot` | Capture the viewport from any camera view so the AI can check its work |
| `morphora_set_reference_image`, `morphora_get_reference_image` | Share a reference photo between you and the AI |
| `morphora_import_model`, `morphora_update_prop` | Attach a self-contained GLB and position it |
| `morphora_design_hair` | Grow and edit hair that fits the head, including hand-placed locks |
| `morphora_design_outfit` | Tailor a top, bottom and shoes to the body, piece by piece |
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

```ts
import { spawnCharacter } from '@character-studio/character-runtime';

const hero = await spawnCharacter({
  config,               // exported from the studio
  position: [0, 0, 0],
});
scene.add(hero.object3D); // rigged, skinned, ready to animate
```

**Copy runtime code** in the studio gives you this snippet with your character filled in.

## 🧱 How it's built

A typed pnpm monorepo on Three.js, React 19 and Vite.

| Package | Responsibility |
| :-- | :-- |
| [`shared-types`](packages/shared-types) | Zod schemas, security limits, migrations |
| [`rigging`](packages/rigging) | `humanoid_v1` skeleton, bone aliases, sockets |
| [`asset-registry`](packages/asset-registry) | Data-driven catalogue and compatibility rules |
| [`asset-loader`](packages/asset-loader) | Reference-counted, size-checked GLB loading |
| [`material-system`](packages/material-system) | Skin tones, inspection materials, texture budgets |
| [`character-assembler`](packages/character-assembler) | Builds a rigged character from a config |
| [`character-exporter`](packages/character-exporter) | GLB and JSON export |
| [`character-runtime`](packages/character-runtime) | One-call spawning for games |
| [`hair-design`](packages/hair-design) | Grows editable anime hair on any `humanoid_v1` head |
| [`outfit-design`](packages/outfit-design) | Tailors editable clothing to the body it is worn on |
| [`motion-retarget`](packages/motion-retarget) | Reads Kimodo motion and fits it to a character |
| [`generators`](packages/generators) | Optional local AI: text to motion, video to animated model |
| [`morphora-mcp`](packages/morphora-mcp) | MCP server and local studio bridge |

Read more in [Architecture](docs/ARCHITECTURE.md), [Character schema](docs/CHARACTER_SCHEMA.md), [Skeleton spec](docs/SKELETON_SPEC.md) and [Asset compatibility](docs/ASSET_COMPATIBILITY.md).

## 🧪 Quality

Every push and pull request runs typechecking, unit tests (Vitest), production builds, a GitHub Pages sub-path build, Playwright end-to-end tests, CodeQL and dependency review. Dependabot keeps dependencies current.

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
- [ ] More faces and eyes in production
- [ ] Accessories and material editing

## 🤝 Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## 📄 License

[MIT](LICENSE). Bundled 3D assets declare their own licences in [`assets/registry.json`](assets/registry.json); all current assets are MIT.

<div align="center">
<br>
<sub>If Morphora helps you, a ⭐ helps others find it. · <a href="#morphora">Back to top ↑</a></sub>
</div>
