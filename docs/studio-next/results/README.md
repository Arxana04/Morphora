# Phase 0 results

Answers to the experiments in the [roadmap](../ROADMAP.md#phase-0-prove-it). The code is in `experiments/studio-next`
and is not part of the product.

**Machine:** Apple M2, 8 cores, 16 GB, macOS 27.2.1. Node 24.22.0, Rust 1.100.0.
**Commit measured:** `49c8555`. **Date:** 25 December 2026. **Raw numbers:** [`raw/`](raw).

| ID | Question | Answer |
| --- | --- | --- |
| [S1](#s1-studio-in-a-mac-window) | Studio in a Tauri window | **Pass**, when served from a local address |
| [S2](PHASE_2.md#s2-antigravity) | Antigravity saves pictures | **Yes, in its own folder.** 8 of 15 drawing runs gave a picture |
| [S3](#s3-rust-scoring) | Rust at least 3 times faster | **Pass**, but in the browser most of the gain is the method |
| [S4](#s2-and-s4-not-run) | AI models by Mac size | **Not run.** Needs disk space, licences and larger Macs |
| [S5](#s5-puppet-runtime) | Use `p2l-runtime` | **No.** Speed passes, licence history does not |
| [S6](#s6-template-fitting) | Template fitting | **Partly.** Numbers pass on a stand-in, hands do not look right |
| [S7](#s7-soft-tissue-in-the-current-shaders) | Soft tissue in current shaders | **Pass** in both looks |

P0.1 and P0.3 are done for body outlines, see [below](#p01-and-p03-known-shapes). P0.2 and P0.4 have not been started, so
phase 0 is still open.

## P0.1 and P0.3: Known shapes

`pnpm bench:body` makes 24 characters, 12 male and 12 female, with settings within 0.3 of a preset. It draws their
outlines from the front, back and side, lets the reader misjudge the head by up to 3%, and rebuilds them. Every run gives
the same numbers. Distances are between the surfaces of the real and the rebuilt body, without clothes.

| Mean, mm | Before fitting | Fitter before this change | Now, with a side view |
| --- | --- | --- | --- |
| Median distance | 6.5 | 2.5 | **2.2** |
| 95% of the surface within | 28.8 | 10.0 | **6.6** |
| Sideways, 95% | 14.6 | 4.4 | **3.5** |
| Depth, 95% | 4.0 | 2.3 | **1.9** |
| Torso depth | 5.7 | 3.5 | **1.6** |

All 24 side views were used. All 12 three-quarter views offered as side views were refused.

**What this does not show.** Only outlines are tested, not reading faces, hair, clothes or colors from pixels. The
characters come from the same body the fitter uses, so drawings by an artist will do worse. Benchmark B (P0.2) is needed
for that.

**In the studio.** One male and one female test character in a T-shirt, trousers and sneakers were photographed from three
sides and rebuilt from the pictures alone:

| | Male before | Male now | Female before | Female now |
| --- | --- | --- | --- | --- |
| Rules passed, of 12 | 6 | 10 | 8 | 10 |
| Leg length, really 1.05 | 1.079 | 1.044 | 1.123 | 1.048 |
| Torso depth, really 0.65 | – | – | 0.53 | 0.64 |

The clothes made most of the difference: sleeves, hem and looseness are now measured. Both characters still miss the hair
outline (83% to 84%, needs 85%) and the shoe color from the front. The landmark for hands also changed, from the widest
point of the arm to the fingertips, so older landmark scores of hanging arms cannot be compared.

**Known haircuts.** `hairError` now also compares how much of the hair is thin loose strands, and hair that ends above the
edge of a portrait counts as ended. Nine haircuts of the studio, each rebuilt from a picture of the face and one of the
back of the head, went from 0.828 to 0.873 mean overlap from the front.

## S1: Studio in a Mac window

The production build ran in a Tauri 2 window, once from Tauri's own address and once from a small server on
`127.0.0.1`. The probe loaded Alex, turned the camera for eight seconds and counted frames.

| | `tauri://localhost` | `http://127.0.0.1` |
| --- | --- | --- |
| WebGL2 | Yes | Yes |
| WebGPU compute, result checked | Yes | Yes |
| Shared memory and WebAssembly threads | **No** | Yes, 4 workers |
| Studio opened by the probe | **No**, stayed on the landing page | Yes |
| Frames a second | – | 60, the screen's limit. 95% within 18.2 ms |

- Decision: serve the app from a local address, with the two cross-origin isolation headers.
- WebGPU worked from both addresses, so the older report of a missing adapter does not apply to this macOS version.
  macOS 15 and 26 were not tested.
- We did not look into why the studio route failed on `tauri://`.
- WebAssembly threads need those headers on the website too. Whether the current host can send them is not checked, so
  the browser version must also work with one thread.

Run: `cargo build --release` in `s1`, then `s1 scheme` or `s1 local <path to apps/creator/dist>`.

## S3: Rust scoring

The outline score, cell counts and colour score from `apps/creator/src/photo/score.ts` were ported to Rust, plus a
software outline renderer and the search from `search.ts`. JavaScript, WebAssembly and native Rust gave the same answers.

| Median ms | JavaScript | WebAssembly | Native |
| --- | --- | --- | --- |
| Outline board | 1.031 | 0.237 | 0.197 |
| Outline overlap | 0.168 | 0.008 | 0.006 |
| Part cells | 1.348 | 0.122 | 0.102 |
| Colour score | 6.230 | 0.318 | 0.242 |

One whole fit of 11 body shapes to a front outline, in Chromium on Metal, middle of three runs or the range:

| | One try | Whole fit | Outline error left |
| --- | --- | --- | --- |
| Today: draw with WebGL, read the picture back | 5.2 ms | 721 to 787 ms | 0.0034 |
| New method in plain JavaScript | 1.7 ms | 277 to 286 ms | 0.0006 |
| New method in WebAssembly | 0.9 ms | 147 to 151 ms | 0.0006 |
| New method, native | 0.6 ms | 97 ms | 0.0006 |

- About 5 times faster in the browser and 7.5 times natively, so the 3 times rule is met.
- **Most of the browser gain is not Rust.** Drawing the outline in software avoids waiting for the graphics card, and
  plain JavaScript already gets 2.6 times from that. WebAssembly adds 1.9 times.
- That JavaScript version could speed up today's studio before any Rust ships.
- Not covered: skinning, face, hair and clothes fitting, and the pauses the studio takes to stay responsive. The gain for
  a full photo match is unmeasured.
- The fit matched the outline but not every slider. One front view cannot tell some shapes apart, so side views matter.

Run: `node run.mjs <work folder> <cargo target folder>`, then `node browser.mjs` with the same arguments, in `s3`.

## S5: Puppet runtime

`p2l-runtime` 1.7.0 with default features, so without its Cubism part.

**Speed: pass.** A made-up rig of 120 meshes, 27,000 points, 26 warps and 24 physics groups took 0.18 ms a frame natively
and 0.26 ms as WebAssembly. The WebAssembly file is 857 KB, or 287 KB compressed. All 86 of its tests pass.

**Quality: not judged.** We found no published sample in its own format, and making one needs the GPL desktop app.

**Licence history: does not pass.** This is an engineering reading, not legal advice.

- `physics.rs` has the same four constants as Live2D's own `CubismPhysics.cpp`, and repeats the same mistake of reusing an
  already rotated value. Its comment says it does so "as that runtime does". Live2D's file is under the Live2D Open
  Software License, not MIT.
- The parent project, psd2live, is GPL-3.0 and says it includes parts of Umamo, a GPL-3.0 project by other people. The
  runtime's author says its deformation rules came from black-box tests. The warp code we compared is written differently
  from Umamo's, which fits that, but we compared only that one file.
- `sim.rs` is a line-by-line port from the GPL app. The same person appears to have written both, so they may relicense it.

Decision: do not ship it or copy from it. Build `mo-puppet` from Anime2.5DRig ideas and our own pendulum physics. The
timing shows a small Rust runtime is easily fast enough. Revisit if the author documents where `physics.rs` came from.

Run: the commands are at the top of `s5/Cargo.toml`.

## S6: Template fitting

No generated mesh was available, so this used a stand-in. Anya's 6,934-point template was fitted to Alex V2's complete
body, with bumps of about 1.5 mm, fine grain and 25 holes added. Error is measured against the clean original. The fit
was given Alex's joints and fingertips with 1.5 to 5 mm of noise, in place of a pose detector.

| mm | Median | 95% within | Target missed, 95% within |
| --- | --- | --- | --- |
| Body | 1.2 | 2.9 | 3.1 |
| Head | 1.1 | 3.1 | 6.3 |
| Left hand | 1.7 | 4.4 | **15.6** |
| Right hand | 1.7 | 4.0 | **12.6** |

- No triangle flipped, in 11 seconds with unoptimised Python. Seven simple test poses gave at most 2 more folded triangles
  than the unfitted template.
- **The hands are not good enough.** The thumb came out short and at the wrong angle, and there is a ledge at the neck.
  The median hides this. The last column shows it, so the test now needs that number too.
- The template's head has slivers, some edges only 0.04 mm long. Fitted one by one they always flip, so each cluster has
  to move as one piece. That covered 655 points, so fine face detail there was carried along, not fitted.
- Letting the template's rest shape follow the fit locks folds in. Keep it fixed.

Still to do: a real generated body with fused fingers and wrong parts, and the AniGuard motions themselves.

Run: `uv run --no-project --with numpy --with scipy python fit.py <repository> <work folder>` in `s6`.

## S7: Soft tissue in the current shaders

A grid of 11 by 11 by 6 offsets in a small texture bent Alex's abdomen by up to 34 mm, in both looks, standing and with a
bent back. The change is about 30 lines added before skinning, to each material, the ink outline and the shadow pass.

![Alex with soft tissue off and on, realistic above and anime below](s7.jpg)

*Pairs show off, then on.*

- **Off:** the anime picture is identical. In the realistic look up to 28 pixels in 490,000 differ, by at most 9 of
  255 levels. Drawing the untouched scene twice gives the same noise: up to 38 pixels, at most 9 levels.
- **On:** no border is visible. In the anime look nothing changed outside the affected triangles. In the realistic look
  shadows also change further away, as they should. Turned normals match the bent surface to 0.0003 degrees.
- **Cost:** under 0.1 ms a frame on this Mac.
- Shadows need their own copy of the change, or they keep the old shape.
- In the anime look, shade lines follow the coarse shirt mesh and turn sharp on a strong bulge. Template V3's even spacing
  should help.
- This tests only the drawing. The movement itself is work package P1.4.

Run: `node run.mjs <work folder>` in `s7`.

## S2 and S4: not run

| | What is missing | What it needs |
| --- | --- | --- |
| S2 | Nothing. It ran on 26 December 2026: see [phase 2](PHASE_2.md#s2-antigravity) | |
| S4 | About 9 GB of free disk. Pixal3D alone is 8.4 GB. HairDeck depends on models whose licences you must accept | Around 60 GB free, your acceptance of those licences, and access to 24 and 32 GB Macs |

Until they run, connecting Antigravity to Morphora over MCP stays the first route, and 16 GB Macs keep the parametric route.
