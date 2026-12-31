# Morphora Studio Next: build plan

Written 25 December 2026 against `main` at `c7152e3`. This is a plan. Nothing described here as new has been built yet.

Morphora should take pictures of a character and return a finished one: a rigged 3D model a game can use, an anime or a
realistic look, believable hair, cloth and soft tissue, and a 2D puppet of the same character. It should run in the
browser and run best on a Mac.

| Read | For |
| --- | --- |
| This page | The decision on Rust, the goals, what to build first, open decisions |
| [Architecture](ARCHITECTURE.md) | Rust core, Mac app, website, file format, performance budgets |
| [Image pipeline](IMAGE_PIPELINE.md) | Antigravity, Gemini key, local and manual routes to reference sheets |
| [Images to 3D](IMAGE_TO_3D.md) | Every body part, how it is measured, how the mesh is built and checked |
| [Physics](PHYSICS.md) | Chest, glutes, legs, stockings, cloth and hair |
| [2D puppets](PUPPET_2D.md) | Layered art or a 3D character to a Live2D-style puppet |
| [Avatar workshop and 2D Live](AVATAR_WORKSHOP.md) | Generate and rig a front drawing, edit a VRM and exchange layered projects |
| [Picture models](PICTURE_MODELS.md) | Drawings to a solid 3D model that looks like them, with movement |
| [Game export](GAME_EXPORT.md) | GLB, VRM, Unity, Unreal, Godot, LODs |
| [Roadmap](ROADMAP.md) | Phases, work packages, acceptance tests, risks |
| [Phase 0 results](results/README.md) | What the first experiments measured, and what they changed |
| [References](REFERENCES.md) | Every link supplied and found, what each gives us, its licence, what we could not verify |

**Labels.** *Target* is a goal we set and have not measured. *Unverified* means the source did not let us confirm it.
Figures credited to another project are that project's own claims.

## Should Morphora be rewritten in Rust?

**Rewrite the engine in Rust. Do not rewrite the studio.**

| Part | Decision | Why |
| --- | --- | --- |
| Fitting, mesh work, physics, 2D puppet runtime, file reading and writing | **Rust**, one source compiled for macOS and for WebAssembly | Heavy numeric loops, shared by the Mac app, the website and game engines |
| Studio interface (about 51,000 lines in `apps/creator`) | **Keep React and TypeScript** | It works, it is tested, and a new interface would add no quality to a character |
| Viewport and looks | **Keep three.js** | The anime and realistic looks patch three.js shaders through `onBeforeCompile`. Moving to another renderer means rewriting both looks before users gain anything |
| Mac app | **Tauri 2 shell** around the same studio, with native Rust for heavy jobs | One interface to maintain |
| Large AI models | **Separate worker processes** in their own language | Their time is spent on the GPU. A Rust wrapper would not make them faster or more accurate |

A full rewrite would spend the whole effort getting back to today's features. Rust also does not improve likeness by
itself. Likeness comes from better reference pictures, measuring more of the body, fitting a clean template and checking
the result against the pictures. Rust makes that loop fast enough to repeat many times.

**Rule for every port.** The Rust version replaces the TypeScript version only when it gives the same result within the
stated tolerance and is at least 3 times faster on the shared benchmark. Otherwise the TypeScript stays.

## What "10 to 100 times better" means

A single multiplier for quality cannot be tested, so each area gets its own number.

| Area | Today | Target |
| --- | --- | --- |
| Body shape controls | 11 morphs, 6 proportions, height | At least 90 named measurements, in centimetres where that makes sense |
| Hands | One size slider | 26 measurements per hand, nails and hand shape |
| Views compared with the pictures | Front, back and face | Front, back, both sides, three-quarter, face, hands and feet |
| Body outline match | Rule: at least 88% | At least 95% on supplied views |
| Face outline match | Rule: at least 92% | At least 96% |
| Error on benchmark bodies with known shape | Not measured | Median at most 5 mm, 95th percentile at most 15 mm |
| Soft-tissue physics | None | Chest, glutes, thighs, calves and abdomen |
| 2D puppets | None | Build, play, edit and export |
| One fitting round | One to two minutes | Under 15 seconds on an M2 |
| Export | GLB and JSON | GLB, VRM 1.0, puppet files, LODs, Unity, Unreal and Godot checks |

"Today" comes from the code and [the match rules](../PHOTO_RULES.md). Existing limits never get looser.

## What a picture can and cannot give

"Every detail" has a physical limit, and the studio should be open about it.

- **A picture has no scale.** The same drawing fits a 150 cm and a 190 cm character. The studio asks for height, or
  estimates it from head-to-body ratio and labels it as an estimate.
- **Hidden surfaces are guesses.** One front picture cannot show the back. We generate the missing views, let the user
  approve them, and mark those areas as inferred.
- **Loose clothing hides the body.** Chest, waist and hip shape under a coat is a range. The studio shows the range and
  asks for a value or a clearer picture.
- **AI meshes are not game models.** They come as one dense shell with no clean edge loops, separate clothes or working
  fingers. We use them as a measuring target and fit Morphora's own clean template to them.

The match report therefore lists three groups: **matched**, **missed** and **inferred**.

## The four ideas that matter most

1. **Fit a clean template to generated geometry.** The AI mesh supplies shape. Morphora's template supplies topology,
   rig, fingers, eyelids, UVs and morphs. See [Images to 3D](IMAGE_TO_3D.md).
2. **Compare, correct one region, compare again.** The best image-to-3D result in the references came from repeated
   close-up comparison rather than from one better prompt. The studio should do this by itself and keep only
   improvements.
3. **Make the 2D puppet from the 3D character.** Other tools guess what is behind the hair and how the head turns.
   Morphora will already have the 3D head, so it can render the hidden parts and head turns directly.
   See [2D puppets](PUPPET_2D.md).

4. **Let agents build, and let the studio measure.** Antigravity connects through MCP, makes the reference pictures and
   builds the character against them. Claude Code and other agents can order pictures through the user's own Antigravity.
   The studio scores every change and keeps only improvements. See [Image pipeline](IMAGE_PIPELINE.md).

## Build order

| Phase | Result | Mac app | Website |
| --- | --- | --- | --- |
| 0. Prove it | Benchmarks and seven short experiments | – | – |
| 1. Rust core | Soft-tissue solver is the first Rust module, live in the studio | Yes | Yes |
| 2. Image studio | Approved reference sheets from Antigravity, Gemini, local or manual routes | All routes | Gemini key and manual |
| 3. Images to 3D | Full measurements, side views, hands, template fitting | Full | Picture fitting without large models |
| 4. Physics | Legs, stockings, cloth, layered hair | High quality | Real-time quality |
| 5. 2D puppets | Build, animate, record and export | Yes | Yes, from layered files or a Morphora character |
| 6. Realistic people | Broader ages and shapes, skin, realistic hair | Full | Lighter textures and hair |
| 7. Games | VRM, LODs, Unity, Unreal and Godot | Yes | GLB and VRM |

The soft-tissue solver goes first because it is small and self-contained, there is an MIT-licensed reference to compare
with, and users will see it at once. It proves the Rust-to-browser path before anything large depends on it.
The [Roadmap](ROADMAP.md) has the work packages and the first ten pull requests.

## Decisions for the project owners

Work can start with the defaults.

| Decision | Default | Why it matters |
| --- | --- | --- |
| Lowest supported Mac | M1 or M2 with 16 GB | Sets which AI models can run locally. The large ones want 24 to 32 GB |
| Live2D (`.moc3`) export | Leave out. Export Inochi2D and Morphora's own open format | An app that uses Live2D's SDK to generate any number of avatars needs Live2D's review and a special agreement |
| Name of the 2D feature | "2D puppet" | "Live2D" is a trademark |
| Hunyuan3D | Do not use | Its licence excludes the EU, the UK and South Korea |
| Realistic body source | Anny, using only its permissively licensed parts | Covers a wide range of ages and shapes with one topology |
| Cloud rendering | None. Users may connect their own accounts | Keeps pictures private and running costs at zero |

## Safety rules

These apply to code, presets, defaults and marketing.

- Soft-tissue motion for the chest and glutes is for adult characters only. It stays off, with no override, for any body
  or library character that is a minor or whose age is unclear.
- Library characters start with it off. Someone must confirm that the character is an adult, with a source, to allow it.
- Measurements for minors cover height, proportions and clothing fit only.
- Physics is presented as animation quality: weight, timing, contact and clothing. Interface text stays clinical.
- A picture of a real person needs the user's confirmation that they may use it. Chest and glute editing is off for
  characters made from such a picture.
- Pictures stay on the device unless the user picks a route that sends them out. The studio names the receiver first.
- Characters from existing series may not be cleared for commercial games. Export repeats the notice already in the
  [README](../../README.md).
