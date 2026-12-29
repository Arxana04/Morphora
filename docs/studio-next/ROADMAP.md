# Roadmap

[Back to the plan](README.md)

Phases are ordered by what depends on what. No calendar dates are given, because the experiments in phase 0 decide how
large several parts are. Each work package is one or a few pull requests, and each ends in a test anyone can run.

Size: **S** one focused pull request, **M** two to four, **L** five or more, split before starting.

## Phase 0. Prove it

Short experiments with a yes or no answer. Results go in `docs/studio-next/results/` with the machine, commit, command
and raw numbers. Experiment code is not merged into the product.

**Status:** S1, S3 and S7 pass. S5 fails on licence history. S6 is partly answered. P0.1 and P0.3 are done for body
outlines. S2, S4, P0.2 and P0.4 are open. See the [results](results/README.md).

| ID | Question | Pass | If it fails |
| --- | --- | --- | --- |
| S1 | Does the studio run in a Tauri window with WebGL2, WebGPU and WebAssembly threads? | All three, or WebGL2 at 60 frames a second | Run without WebGPU. If WebGL2 is slow too, use Electron |
| S2 | Can `agy -p` save a requested picture to a known folder, with a reference attached, 10 times out of 10? | 10 of 10 files found and verified | Keep direction A, use Gemini or manual for other agents |
| S3 | Can Rust score an outline and fit parameters at least 3 times faster than today's code, natively and in the browser? | 3 times in both | Port only the native part |
| S4 | Which AI models fit on 16, 24 and 32 GB Macs? Test layer separation, HairDeck, Pixal3D and one image model | Peak memory and time recorded, no heavy swapping | Raise that model's minimum memory |
| S5 | Is `p2l-runtime` good enough to be our puppet runtime? | Speed, quality and licence history all pass | Build `mo-puppet` from the Anime2.5DRig ideas |
| S6 | Does template fitting work on one generated body and one hand without breaking the mesh? | Under 5 mm median, under 5 mm at 95% from the target back to the fit on body and hands, no flipped faces, AniGuard poses pass | Use control-point fitting only |
| S7 | Does soft tissue from a lattice texture look right in the current shaders? | Same picture with the feature off, no visible border with it on | Bend vertices on the CPU |

| ID | Work | Size | Done when |
| --- | --- | --- | --- |
| P0.1 | Benchmark A generator: 24 characters with known shape | M | Repeated runs give the same pictures and measurements |
| P0.2 | Benchmark B: art with written permission | M | 24 items, each with a permission record |
| P0.3 | Score today's version on both | S | Baseline table is published |
| P0.4 | `morphora bench` for speed and memory | S | Results within 5% across three runs |

**Exit:** all seven answers written down, and this plan updated to match.

## Phase 1. Rust core and first visible result

**Status:** P1.2, P1.3 and P1.7 are done. P1.1 is built and waits for its first run on Linux. P1.9 has equal scores and
meets its speed target in half the cases. The solver of P1.4 is done. Drawing it, and P1.6, wait for a body recorded as
adult. See the [results](results/PHASE_1.md).

**P1.8 is partly done.** The [Mac app](../../apps/desktop/README.md) opens, edits and saves characters and recovers unsaved work.
Signing for other Macs and updates are open. Signing needs an Apple Developer ID.

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P1.1 | Cargo workspace, CI for format, lint, tests, WebAssembly and licences | M | – | CI runs on Mac and Linux |
| P1.2 | `mo-wasm` loader with TypeScript fallback | S | P1.1 | Studio works when the module is blocked |
| P1.3 | Document version 2 and migration | L | – | Every saved test character looks the same before and after |
| P1.4 | `mo-sim` game-level tissue, using the MIT `jiggle-sim` model | M | P1.1, S7 | Physics tests for game level pass |
| P1.5 | Hero lattice, volume and support | L | P1.4 | Volume within 1% in normal motion |
| P1.6 | Physics panel, presets and tuning maps | M | P1.4 | A new user can set a natural preset and see it move |
| P1.7 | Adult-only checks in document, studio, file import and MCP | S | P1.3 | Tests cannot switch it on for a minor or unknown age |
| P1.8 | Mac shell with files, menus and updates | L | S1 | Signed build opens, edits and saves a character |
| P1.9 | Software outline renderer and scorer, first in TypeScript, then in Rust | M | S3 | Same scores as today within 0.1%, at least 3 times faster than today |

**Exit:** website and Mac app run the same Rust tissue solver. Speed budgets are met on an M2.

## Phase 2. Image studio and agents

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P2.1 | `packages/image-studio`: sheet plan, recipes, storage | M | P1.3 | A plan lists exactly the missing sheets |
| P2.2 | Automatic picture checks | L | P2.1 | Finds 95% of planted faults, with under 5% false alarms |
| P2.3 | Approval screens | M | P2.1 | No build starts without an approved master |
| P2.4 | MCP: plan, submit, status, measure, build, compare | M | P2.1 | Contract tests for each tool |
| P2.5 | **Direction A.** Morphora builder skill for Antigravity | M | P2.4 | From one request, Antigravity completes a benchmark character with only sheet approvals from the user |
| P2.6 | **Direction B.** `morphora_generate_sheet` through `agy` | M | S2, P2.4 | Claude Code and Codex each get a checked sheet through a signed-in Antigravity |
| P2.7 | Gemini key route with price shown first | M | P2.1 | Key is absent from logs, projects and exports |
| P2.8 | Manual route | S | P2.1 | Works on the website with no account |
| P2.9 | Local image worker | M | S4 | Runs offline on a supported Mac |
| P2.10 | Job graph, cache, cancel and resume | L | P1.1 | Closing the app mid-job loses at most one step |

**Exit:** one drawing becomes a complete approved set through each available route.

## Phase 3. Images to 3D

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P3.1 | Cameras for front, side, back and three-quarter views | M | P1.9 | Camera error under 1 degree on benchmark A |
| P3.2 | Side-view outlines in the match rules | M | P3.1 | Side score appears in the report, no existing limit lowered |
| P3.3 | Body landmarks for drawings | L | P0.1 | Within 2% of body height |
| P3.4 | Measurement engine and panel | L | P3.1, P3.3 | Height, girth and range targets met |
| P3.5 | Template V3, male and female | L | P1.3 | StyleGuard and AniGuard pass |
| P3.6 | Hands from close-ups | L | P3.4, P3.5 | Finger length within 3 mm |
| P3.7 | Template fitting in `mo-fit` | L | S6, P3.5 | Benchmark A surface target met |
| P3.8 | Pixal3D worker and GLB import | M | S4, P2.10 | Either source reaches the same fitting step |
| P3.9 | Real-pixel textures | L | P3.7 | Text and eyes match the source, coverage map saved |
| P3.10 | HairDeck worker and conversion to Morphora locks | L | S4 | Imported hair is editable and moves |
| P3.11 | Clothing and shoe fitting | L | P3.7 | No skin through cloth in test poses |
| P3.12 | Props, tattoos, scars and muscle lines | M | P3.9 | Each planted detail found or reported as missed |
| P3.13 | Region improvement loop | L | P3.2, P3.7, P3.9 | Chosen over today's version in 80% of benchmark B pairs |

**Exit:** the accuracy table in [Images to 3D](IMAGE_TO_3D.md#proving-it-works) is met or every miss is published.

## Phase 4. Full physics

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P4.1 | Hip, knee and ankle corrective shapes | L | P3.5 | Knee volume loss at most 10% at 120 degrees |
| P4.2 | Glutes, thighs, calves and abdomen | M | P1.5, P4.1 | Region tests pass, including sitting |
| P4.3 | Contact and the contact test | L | P1.5 | Bone layer never pierced, dent spreads smoothly |
| P4.4 | Stockings and tights | M | P4.1 | Stretch, sheerness, bands and tears follow the leg |
| P4.5 | Shoes and foot shape | M | P3.5 | Heel test poses keep the foot on the ground |
| P4.6 | Live cloth with CPU fallback | L | S1 | Test moves pass on both |
| P4.7 | Tissue and cloth affect each other | M | P4.3, P4.6 | Fitted cloth reduces motion, loose cloth does not |
| P4.8 | Hair springs in Rust with neck and shoulder contact | M | P1.2 | Same motion as today before new features are enabled |
| P4.9 | Bake to bones and morph frames | M | P4.2 | Average error at most 15% of peak movement |

## Phase 5. 2D puppets

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P5.1 | Format, runtime and web player | L | S5 | Neutral pose matches the art |
| P5.2 | Layers from See-through or PSD | M | S4, P2.10 | Parts named, original pixels kept |
| P5.3 | Head turns in nine directions | L | P5.1 | 2% landmark target met |
| P5.4 | Expressions, vowels and gaze | M | P5.3 | Blink and mouth tests pass |
| P5.5 | Hair, body, arms and hands | L | P5.3 | Thirteen safety poses pass |
| P5.6 | **Puppet from a 3D character** | L | P5.3, P3.9 | No AI-painted area in a puppet made this way |
| P5.7 | Editor | L | P5.1 | An artist can repair a failed automatic setup |
| P5.8 | Webcam, microphone, recording and streaming window | M | P5.4 | Camera frames never leave the device |
| P5.9 | Inochi2D and PSD export | M | P5.1 | Files open in the target tools |

## Phase 6. Realistic people

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P6.1 | Shape range from Anny on template V3 | L | P3.5 | Broad set of adult ages, builds and heights within 5 mm |
| P6.2 | Face, eyes, teeth, 52 shapes | L | P3.5 | Expression sheet passes review |
| P6.3 | Skin material | L | P3.9 | Stable in three lighting setups |
| P6.4 | Realistic hair cards from strands | L | P3.10 | Five hair types reviewed by people who have them |
| P6.5 | Photo lens correction and consent step | M | P3.1 | Close-up photos no longer widen the nose |

## Phase 7. Games

| ID | Work | Size | Depends on | Done when |
| --- | --- | --- | --- | --- |
| P7.1 | LOD builder | L | P3.7 | Limits met, outlines stable |
| P7.2 | VRM 1.0 export | L | P4.8 | Reads in three-vrm and UniVRM |
| P7.3 | `mo-ffi` | M | P1.4 | No memory growth in an hour-long run |
| P7.4 | Godot package | M | P7.3 | Windowless CI test passes |
| P7.5 | Unity package | L | P7.3 | Sample scene checked on current long-term release |
| P7.6 | Unreal plugin | L | P7.3 | Sample project checked on current release |
| P7.7 | Export screen and licence summary | M | P7.1 | Warns before each limit |

## First ten pull requests

Each is useful alone and goes to `main` through the normal checks.

1. `test: add the known-shape character benchmark`
2. `docs: publish the baseline scores`
3. `feat: add the Rust workspace and its CI`
4. `feat: load the Rust module with a TypeScript fallback`
5. `feat: add character document version 2 and migration`
6. `feat: add the game-level tissue solver`, off by default
7. `feat: add adult-only checks for tissue physics`, merged before any control is visible
8. `feat: add the physics panel and tuning maps`
9. `feat: plan and submit reference sheets through MCP`
10. `feat: add the Morphora builder skill for Antigravity`

The experiments run alongside 1 to 4. Pull request 7 must land before 8.

## Work that can run side by side

| Track | Main folders | Waits for |
| --- | --- | --- |
| Core and physics | `crates/`, physics panel | Nothing |
| Images and agents | `packages/image-studio`, `packages/morphora-mcp`, `packages/generators` | Document version 2 |
| 3D fitting | `crates/mo-fit`, `apps/creator/src/photo` | Benchmark, scorer |
| Character art | Template V3, corrective shapes, garments | StyleGuard review |
| Puppet | `crates/mo-puppet`, `apps/creator/src/puppet` | S5 |

Two tracks never edit the same folder at once. Document changes go through one owner.

## Rules for every work package

- Follow [AGENTS.md](../../AGENTS.md). Branch from `main`, pull request into `main`, all required checks.
- Add a test that fails without the change. Never loosen a limit.
- Report speed and memory before and after.
- New dependency or model: add its licence to `THIRD_PARTY_NOTICES.md` first.
- New feature: works or is clearly unavailable on the website. It never fails silently.
- Keep unfinished work behind a setting that is off.

## Risks

| Risk | Sign | Response |
| --- | --- | --- |
| Plan is too large | A phase grows by half | Ship phases 1 to 3 as a complete product before starting 5 and 6 |
| Models do not fit on 16 GB | S4 | Parametric route stays the default there, and mesh import stays open |
| Generated views disagree with each other | Checks fail repeatedly | Fewer generated views, more user input, wider ranges in the report |
| Antigravity changes its command or terms | S2 rerun fails in the monthly check | Direction A, Gemini and manual keep working |
| Template fit damages the mesh | AniGuard fails | Return to the last good pass, reduce freedom |
| Tauri web view limits | S1 | WebGL2, then Electron |
| Website gets heavy | Module over 1.5 MB | Load on demand, move the feature to the Mac app |
| Licence problem in a model or repository | Review finds a conflict | Replaceable workers, no copied code without a licence |
| Soft-tissue features are misused | Any path around the age check | Treat as a release-blocking bug |

## When to stop or change course

- **Rust:** if P1.9 is not 3 times faster in the browser, keep Rust for native work only.
- **Template fitting:** if benchmark A does not improve by at least 30% on today's error, improve measurements first.
- **Hero physics:** if people cannot tell it from game level in blind clips, ship game level only.
- **Own puppet runtime:** `p2l-runtime` did not pass S5, so write `mo-puppet`. Reconsider only if its physics code gets a
  clear origin.
